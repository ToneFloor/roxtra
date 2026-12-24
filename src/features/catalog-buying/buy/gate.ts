// The payment gate: check, save "started", send once, save the end. Every connection is passed in, so all of it runs in a test.
import { robux } from "../../../core/format";
import { balanceUrl, cheapestListing, detailsUrl, offerFromAsset, offerFromBundle, ownedUrl, posInt, purchaseRequest, resaleRequest, resellersUrl, row, uuid } from "./offer";
import { NotSent, plainAnswer, readOutcome } from "./outcome";
import type { Checked, Gate, Job, Ledger, NoOffer, Order, Outcome, PayResult, Payment, PurchaseRequest, Ref, RunResult, Spend } from "./types";

export interface GateIO {
  /** GET, never from a cache. */
  read(url: string): Promise<unknown>;
  /** Sends once, as `as`. Returns Roblox's status and body, 0 for no answer. Throws NotSent when nothing left the browser. `signal` may only stop what
   *  has not left yet. `until`: not sent when the clock is past it at the last look before the request leaves; a tab that stood still can miss `signal`. */
  send(r: PurchaseRequest, as: number, signal: AbortSignal, until: number): Promise<{ status: number; body: unknown }>;
  /** Ends every payment that was not sent yet. */
  signal?: AbortSignal;
  /** Who is signed in, asked from Roblox now. null: nobody. undefined: Roblox didn't say. */
  viewer(): Promise<number | null | undefined>;
  ledger: Ledger;
  payment(j: Job): Payment;
}

const NOTHING = "Nothing was bought.";
const WHY: Record<NoOffer["reason"], string> = { limited: `It is a Limited. ${NOTHING}`, offsale: `It is off sale. ${NOTHING}`, experiences: `It is only sold inside games. ${NOTHING}`, unknown: `Roblox did not return its price. ${NOTHING}` };
const SWITCHED = `You are no longer logged in to the same Roblox account. ${NOTHING}`, UNSAID = `Couldn't check who is logged in. ${NOTHING}`;
const STOPPED = `Stopped. ${NOTHING}`;
const PAID = "You paid for this a moment ago. Nothing was bought now.";
const OPEN = "An earlier payment for this has no clear answer yet. Check it first.", LATE = "The first payment can still go through. Nothing was sent now; try again in about 10 minutes.";
const BUSY = `Another tab is buying for this account. ${NOTHING}`;
/** No request starts later than this after its reservation was asked for: from then on the record lets another tab try again. */
const SEND_MS = 60_000;
const whole = (v: unknown): number | null => (Number.isSafeInteger(v) && (v as number) >= 0 ? v as number : null);

/** Save, send once, save the end. A second try that is refused says nothing about the first one, so that stays open. */
export async function through<A extends { kind: string }>(ledger: Ledger, s: Spend, again: boolean | string | undefined, send: (token: string, late: AbortSignal, until: number) => Promise<A>, end: (a: A) => "done" | "failed" | "unknown"): Promise<{ sent: A; id: string } | { open: Job }> {
  const id = crypto.randomUUID(), until = Date.now() + SEND_MS, late = AbortSignal.timeout(SEND_MS);
  let r;
  try { r = await ledger.reserve(s, { id, ...(again === undefined ? {} : { again }) }); }
  catch (e) { void ledger.settle(s.uid, id, "failed", id).catch(() => {}); throw new NotSent(e instanceof Error ? e.message : "The payment couldn't be saved"); }
  if (!r.ok) return { open: r.open };
  const job = r.job, second = r.again;
  const close = async (how: "done" | "failed" | "unknown") => { const to = how === "failed" && second ? "unknown" : how; await ledger.settle(s.uid, job.id, to, id).catch(() => ledger.settle(s.uid, job.id, to, id)).catch(() => {}); }; // not saved: it stays open, the safe side
  let a: A;
  try {
    if (Date.now() > until) throw new NotSent("Too late"); // the tab stood still: its timer may not have run yet, and the user may have sent this again elsewhere
    a = await send(job.token, late, until);
  } catch (e) { await close(e instanceof NotSent ? "failed" : "unknown"); throw e; }
  await close(end(a));
  return { sent: a, id: job.id };
}
/** bought and still pending stays open until a read confirms it. */
const endOf = (o: Outcome): "done" | "failed" | "unknown" => o.kind === "bought" ? o.pending ? "unknown" : "done" : o.kind === "unknown" ? "unknown" : o.owned ? "done" : "failed";

export function createGate(io: GateIO): Gate {
  const ask = (url: string) => io.read(url).then((v) => ({ v }), () => null);

  const check: Gate["check"] = async (ref: Ref, o = {}): Promise<Checked> => {
    const since = Date.now();
    const viewer = await io.viewer().catch(() => undefined);
    const no = (reason: Exclude<Checked, { ok: true }>["reason"], message: string, name: string | null = null, payment?: Payment): Checked => ({ ok: false, reason, name, message, ...(payment && viewer ? { payment, viewer } : {}) });
    const unread = (what: string, name: string | null = null) => no("unreadable", `Couldn't read ${what}. ${NOTHING}`, name);
    if (viewer === undefined) return no("unreadable", UNSAID);
    if (o.viewer !== undefined && o.viewer !== viewer) return no("account", SWITCHED);
    if (!viewer) return no("loggedOut", `You are logged out of Roblox. ${NOTHING}`);
    const [details, has, cash] = await Promise.all([ask(detailsUrl(ref.kind, ref.id)), ask(ownedUrl(viewer, ref.kind, ref.id)), ask(balanceUrl(viewer))]);
    if (!details) return unread("this item");
    if (row(details.v)?.[ref.kind === "Bundle" ? "id" : "AssetId"] !== ref.id) return unread("this item"); // about another item: nothing in it counts
    const found = ref.kind === "Bundle" ? offerFromBundle(details.v) : offerFromAsset(details.v), name = found.ok ? found.offer.name : found.name;
    const target = `${ref.kind}:${ref.id}`, sale = found.ok ? { item: found.offer.collectibleItemId, product: found.offer.productId } : null;
    const ids: Record<string, string | number> = { ...(name ? { name } : {}), ...(sale?.item ? { item: sale.item } : {}), ...(sale?.product ? { product: sale.product } : {}) };
    let open: Job | null, paid: boolean;
    try { open = await io.ledger.open({ uid: viewer, kind: "buy", target, ids }); paid = await io.ledger.paid({ uid: viewer, kind: "buy", target, ids }); } catch { return unread("your earlier payments", name); }
    if (has?.v === true) {
      if (open) await io.ledger.settle(viewer, open.id, "done").catch(() => {}); // the read proves it
      return no("owned", `You already own ${name ?? "this"}.`, name);
    }
    if (has?.v !== false) return unread("whether you own this", name);
    if (open && open.id !== o.again?.id) return no("open", OPEN, name, { ...io.payment(open), target, name }); // a raw request saved only sale ids: recheck needs the item
    if (paid) return no("owned", PAID, name); // "not owned" is an old answer
    const balance = whole(row(cash?.v)?.["robux"]);

    if (o.resale && !found.ok && found.reason === "limited") {
      const item = uuid(row(details.v)?.["CollectibleItemId"]) ?? uuid(row(row(details.v)?.["collectibleItemDetail"])?.["collectibleItemId"]);
      if (!item) return no("limited", `This Limited can only be bought on its item page. ${NOTHING}`, name);
      let unclear: Job | null, had: boolean;
      try { unclear = await io.ledger.open({ uid: viewer, kind: "buy_resale", target: item }); had = await io.ledger.paid({ uid: viewer, kind: "buy_resale", target: item }); } catch { return unread("your earlier payments", name); }
      if (unclear && unclear.id !== o.again?.id) return no("open", OPEN, name, io.payment(unclear));
      if (had) return no("owned", PAID, name);
      const list = await ask(resellersUrl(item)), listing = cheapestListing(list?.v);
      if (!list) return unread("who sells it", name);
      if (!listing) return no("offsale", `No reseller has it for sale right now. ${NOTHING}`, name);
      if (balance === null) return unread("your Robux balance", name);
      const offer = { kind: ref.kind, id: ref.id, name: name ?? `#${ref.id}`, price: listing.price, sellerId: listing.sellerId, sellerType: listing.sellerType, sellerName: null, collectibleItemId: item, collectibleProductId: listing.collectibleProductId, productId: null };
      return { ok: true, offer, listing, balance, order: { viewer, kind: "buy_resale", target: item, name: offer.name, price: listing.price, since, ids: { name: offer.name, instance: listing.collectibleItemInstanceId }, request: (t) => resaleRequest(item, listing, viewer, t) } };
    }
    if (!found.ok) return no(found.reason, WHY[found.reason], name);
    if (balance === null) return unread("your Robux balance", name);
    const { offer } = found;
    return { ok: true, offer, listing: null, balance, order: { viewer, kind: "buy", target, name: offer.name, price: offer.price, since, ids, request: (t) => purchaseRequest(offer, viewer, t) } };
  };

  const pay: Gate["pay"] = async (order: Order, o = {}): Promise<PayResult> => {
    const refuse = (code: string, message: string): Outcome => ({ kind: "refused", code, message }), gone = () => !!(o.signal?.aborted || io.signal?.aborted);
    if (!posInt(order.viewer) || !order.target || whole(order.price) === null || !posInt(order.since) || order.since > Date.now()) return refuse("Unreadable", `Something about this payment can't be read. ${NOTHING}`);
    try { order.request(crypto.randomUUID()); } catch { return refuse("Ids", `Roblox's answer had IDs we can't use. ${NOTHING}`); }
    const now = await io.viewer().catch(() => undefined);
    if (gone()) return refuse("Stopped", STOPPED); // a read that was cut off says nothing
    if (now === undefined) return refuse("Unchecked", UNSAID);
    if (now !== order.viewer) return refuse("Account", SWITCHED);
    const m = order.kind === "buy" ? /^(Asset|Bundle):(\d+)$/.exec(order.target) : null;
    if (m && Date.now() - order.since > 5000) { // the confirm may have been open for an hour
      const has = await ask(ownedUrl(order.viewer, m[1] as Ref["kind"], Number(m[2])));
      if (has?.v === true) { if (o.again) await io.ledger.settle(order.viewer, o.again.id, "done").catch(() => {}); return { ...refuse("Owned", `You already own ${order.name}. ${NOTHING}`), owned: true } as Outcome; }
      if (has?.v !== false) return refuse("Unreadable", `Couldn't read whether you own this. ${NOTHING}`);
    }
    const read = order.answer === "status" ? plainAnswer : order.answer ?? readOutcome;
    try {
      const r = await through(io.ledger, { uid: order.viewer, kind: order.kind, target: order.target, quote: order.price, ids: { ...order.ids }, since: order.since }, o.again?.id, async (token, late, until): Promise<Outcome> => {
        let a;
        if (gone()) throw new NotSent(STOPPED); // the last look: after the checks, the lock and the saved record, nothing is awaited any more
        try { a = await io.send(order.request(token), order.viewer, o.signal ? AbortSignal.any([late, o.signal]) : late, until); } catch (e) { if (e instanceof NotSent) throw e; a = { status: 0, body: null }; }
        return read(a.status, a.body);
      }, endOf);
      if ("open" in r && r.open.state === "done" && !o.again) return { kind: "refused", code: "Paid", message: PAID, owned: order.kind === "buy" };
      return "open" in r ? { kind: "open", payment: io.payment(r.open), message: o.again ? LATE : OPEN } : r.sent;
    } catch (e) {
      if (e instanceof NotSent && gone()) return refuse("Stopped", STOPPED);
      if (!(e instanceof NotSent)) return read(0, null);
      return e.switched ? refuse("Account", SWITCHED) : refuse("NotSent", `The payment couldn't be started. ${NOTHING}`);
    }
  };

  const run: Gate["run"] = async (lines, o) => {
    const todo = lines.map((l) => ({ ...l })), id = crypto.randomUUID(), amount = (n: number) => (n === 0 ? "Free" : robux(n));
    const out: RunResult = { bought: [], skipped: [], notSent: [], failed: null, unknown: null, stoppedByUser: false, reason: null };
    const turn = async (on: boolean) => { try { return (await io.ledger.lease(o.viewer, id, on)) === true; } catch { return false; } }; // no answer is no turn
    /** One line. false: the run ends here, and a line without an end of its own was not sent. */
    const one = async (l: (typeof todo)[number]): Promise<boolean> => {
      const say = (state: Parameters<typeof o.progress>[1], text: string) => o.progress(l.key, state, text);
      const stopped = () => { out.stoppedByUser = true; out.reason = "Stopped."; return false; };
      const skip = (message: string) => { out.skipped.push(l.key); say("skipped", message === PAID ? PAID : "You own it"); return true; };
      const end = (state: "failed" | "unknown", message: string) => { out[state] = l.key; out.reason = `${l.name}: ${message}`; say(state, message); return false; };
      if (o.signal.aborted) return stopped();
      say("checking", "Checking");
      const c = await check({ kind: l.kind, id: l.id }, { viewer: o.viewer, resale: l.resale });
      if (o.signal.aborted) return stopped(); // a check that was cut off says nothing
      if (!c.ok) return c.reason === "owned" ? skip(c.message) : end(c.reason === "open" ? "unknown" : "failed", c.message);
      if (!!c.listing !== l.resale) return end("failed", `It is now sold in another way. ${NOTHING}`);
      if (c.order.price !== l.expected) return end("failed", `Your confirmed price was ${amount(l.expected)}, the current one is ${amount(c.order.price)}. ${NOTHING}`);
      if (c.balance < c.order.price) return end("failed", `Your balance is too small. ${NOTHING}`);
      const mine = await turn(true); // again before each payment: a computer that slept has lost it
      if (o.signal.aborted) return stopped();
      if (!mine) return end("failed", BUSY);
      say("buying", "Buying");
      const r = await pay(c.order, { signal: o.signal });
      if (r.kind === "bought") { out.bought.push(l.key); say("bought", r.pending ? "Roblox is still working on it" : `Bought: ${amount(c.order.price)}`); return true; }
      if (r.kind !== "refused") return end("unknown", r.message);
      if (r.code === "Stopped" || (r.code === "Unreadable" && o.signal.aborted)) return stopped(); // nothing left the browser
      return r.owned || r.code === "Paid" ? skip(r.message) : end("failed", r.message);
    };
    let at = 0;
    try {
      if (await turn(true) || o.signal.aborted) while (at < todo.length && await one(todo[at]!)) at++;
      else out.reason = BUSY;
    } finally { await turn(false); }
    for (const l of todo.slice(out.failed === null && out.unknown === null ? at : at + 1)) { out.notSent.push(l.key); o.progress(l.key, "notsent", "Not bought"); }
    return out;
  };

  return {
    check, pay, run,
    async open(viewer, kind, target) { const j = await io.ledger.open({ uid: viewer, kind, target }); return j && io.payment(j); },
    paid: (viewer, kind, target) => io.ledger.paid({ uid: viewer, kind, target }),
    async recheck(viewer, p) {
      const m = p.kind === "buy" ? /^(Asset|Bundle):(\d+)$/.exec(p.target) : null; // a second copy of a Limited can be bought on purpose: owning one proves nothing
      const v = m ? (await ask(ownedUrl(viewer, m[1] as Ref["kind"], Number(m[2]))))?.v : null;
      if (v !== true) return v === false ? "no" : "unreadable";
      await io.ledger.settle(viewer, p.id, "done");
      return "bought";
    },
    proven: (viewer, p) => io.ledger.settle(viewer, p.id, "done"),
    disproven: (viewer, p) => io.ledger.settle(viewer, p.id, "failed"),
  };
}
