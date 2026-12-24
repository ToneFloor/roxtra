// roxtra_trades. Sending and countering go through the payment record: after a lost answer the trade lists show whether it went out.
import { type Fetch, request } from "../../worker/roblox";
import { priorSpend, type Spend, spend } from "../../worker/spend";
import { clampLimit, isObj, type Obj, posInt, qs, robux } from "../../worker/value";
import { type Action, dry, get, idList, idOf, me, num, pages, pageSize, send as write, stop, str, type Tools, twoStep, userOr, uuid, wrong } from "../kit";
import { rolimons } from "./read";

const TR = "https://trades.roblox.com", VALUE = "https://accountsettings.roblox.com/v1/trade-value";
const typeOf = (p: Obj): string => ["Inbound", "Outbound", "Completed", "Inactive"].includes(str(p.tradeType)) ? str(p.tradeType) : wrong("tradeType must be Inbound, Outbound, Completed or Inactive.");

type Offer = { userId: number; robux: number; ids: string[]; items: Obj[] };
/** Both sides from `uid`'s view. Null unless every item and amount can be read: a gap would hide something from the accept check. */
function sides(d: unknown, uid: number): { mine: Offer; theirs: Offer; status: string } | null {
  if (!isObj(d)) return null;
  const [a, b] = [d.participantAOffer, d.participantBOffer].map((o): Offer | null => {
    if (!isObj(o) || !isObj(o.user) || !posInt(o.user.id) || !Array.isArray(o.items)) return null;
    const ids = o.items.map((i) => isObj(i) ? uuid(i.collectibleItemInstanceId) : null), amount = robux(o.robux);
    return amount === null || ids.includes(null) || new Set(ids).size !== ids.length ? null : { userId: o.user.id as number, robux: amount, ids: (ids as string[]).sort(), items: o.items as Obj[] };
  });
  if (!a || !b || (a.userId !== uid && b.userId !== uid)) return null;
  return a.userId === uid ? { mine: a, theirs: b, status: str(d.status) } : { mine: b, theirs: a, status: str(d.status) };
}
const same = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && [...a].sort().join() === [...b].sort().join();
const copies = (v: unknown): string[] | null => v === undefined ? [] : Array.isArray(v) && v.length <= 40 && v.every(uuid) ? [...new Set(v.map(uuid) as string[])] : null;

/** Those of `ids` that `uid` can't trade right now, or that are on hold. `cut`: only a part of the list could be read, so nobody knows. */
async function untradable(uid: number, ids: readonly string[], f: Fetch): Promise<{ ids: string[]; cut: boolean }> {
  const { rows, nextCursor } = await pages(`${TR}/v2/users/${uid}/tradableItems${qs({ limit: 50 })}`, f, 10, "", "items");
  const has = new Set(rows.flatMap((r) => Array.isArray(r.instances) ? r.instances : []).filter((x) => isObj(x) && x.isOnHold !== true).map((x) => uuid(x.collectibleItemInstanceId))), gone = ids.filter((x) => !has.has(x));
  return { ids: gone, cut: !!nextCursor && gone.length > 0 };
}

type Deal = { other: number; give: string[]; want: string[]; robuxGive: number; robuxGet: number };
/** Did this offer reach Roblox? Looks at every trade with that person since the first try, wherever it ended up. */
const settle = (d: Deal, uid: number, f: Fetch) => async (job: { at: number }): Promise<Obj | null | false> => {
  const from = job.at - 60_000; // two clocks
  let whole = true;
  for (const type of ["Outbound", "Completed", "Inactive"]) {
    const { rows, nextCursor } = await pages(`${TR}/v1/trades/${type}${qs({ limit: 100, sortOrder: "Desc" })}`, f, 1), at = rows.map((t) => Date.parse(str(t.created)));
    if (at.some(Number.isNaN)) return null;
    whole &&= !nextCursor || at.some((x) => x < from);
    for (const [i, t] of rows.entries()) {
      if (at[i]! < from || (isObj(t.user) && posInt(t.user.id) !== d.other)) continue;
      const s = sides(await get(`${TR}/v2/trades/${idOf(t, "id")}`, f), uid); if (!s) return null;
      if (s.theirs.userId === d.other && same(s.mine.ids, d.give) && same(s.theirs.ids, d.want) && s.mine.robux === d.robuxGive && s.theirs.robux === d.robuxGet) return { sent: true, tradeId: t.id, status: s.status };
    }
  }
  return whole && Date.now() - job.at > 60_000 ? false : null;
};
async function offer(p: Obj, f: Fetch, d: Deal, uid: number, url: string, kind: string) {
  const code = twoStep(p), body = { senderOffer: { userId: uid, robux: d.robuxGive, collectibleItemInstanceIds: d.give }, recipientOffer: { userId: d.other, robux: d.robuxGet, collectibleItemInstanceIds: d.want } };
  const s: Spend = { uid, since: Date.now(), kind, target: `${d.other}:${[...d.give].sort()}:${[...d.want].sort()}:${d.robuxGive}:${d.robuxGet}`, noForce: true,
    check: "No such trade is in your trade lists yet. Wait a minute and call again: the lists are read first, and the trade is only sent when it is in none of them." };
  const prior = await priorSpend(s, p, settle(d, uid, f)); if (prior) return prior;
  const [mine, theirs] = await Promise.all([untradable(uid, d.give, f), untradable(d.other, d.want, f)]), missing = [...mine.ids, ...theirs.ids];
  if (mine.cut || theirs.cut) stop("lookup_failed", "Some items were not found, but only a part of their owner's tradable items could be read. Nothing was sent. Try again in a minute, or send it on roblox.com.", { missing });
  if (missing.length) stop("not_owned", "Some items are not (or no longer) tradable by their owner, or are on hold. Nothing was sent.", { missing });
  if (p.dryRun === true) return dry("POST", url, body);
  const x = await spend(s, {}, () => request(url, { method: "POST", body, ...code }, f));
  return x.ok ? { sent: true, result: x.r.data } : x;
}
function deal(p: Obj, other: number, uid: number): Deal {
  const give = copies(p.give), want = copies(p.get), robuxGive = robux(p.robuxGive ?? 0), robuxGet = robux(p.robuxGet ?? 0);
  if (other === uid) wrong("userId must be the other trader.");
  if (!give || !want || robuxGive === null || robuxGet === null) return wrong("give/get must be lists of collectibleItemInstanceIds; robuxGive/robuxGet whole Robux.");
  return give.length || want.length ? { other, give, want, robuxGive, robuxGet } : wrong("A trade needs at least one item.");
}
/** The live trade, for counter and accept. */
async function live(p: Obj, f: Fetch) {
  const id = idOf(p, "tradeId"); twoStep(p);
  const uid = await me(f), s = sides(await get(`${TR}/v2/trades/${id}`, f), uid) ?? stop("bad_response", "Could not read every item and Robux amount of this trade. Nothing was sent.");
  if (p.userId !== undefined && posInt(p.userId) !== s.theirs.userId) wrong(`This trade is with user ${s.theirs.userId}, not ${p.userId}.`);
  return { id, uid, ...s };
}
const terms = (mine: Offer, theirs: Offer) => ({ give: mine.ids, get: theirs.ids, robuxGive: mine.robux, robuxGet: theirs.robux });
const decline: Action = (p, f) => { const tradeId = idOf(p, "tradeId"); return write(p, f, "POST", `${TR}/v1/trades/${tradeId}/decline`, {}, { tradeId }); };

export const trades: Tools[string] = {
  list: (p, f) => get(`${TR}/v1/trades/${typeOf(p)}${qs({ limit: pageSize(p.limit, [10, 25, 50, 100], 25), sortOrder: "Desc", cursor: p.cursor })}`, f),
  async count(p, f) {
    if (typeOf(p) !== "Outbound") return get(`${TR}/v1/trades/${typeOf(p)}/count`, f);
    const r = await pages(`${TR}/v1/trades/Outbound${qs({ limit: 100, sortOrder: "Desc" })}`, f, 5); // Outbound/count answers 400
    return { count: r.rows.length, ...(r.nextCursor ? { atLeast: true } : {}) };
  },
  async get(p, f) {
    const tradeId = idOf(p, "tradeId"), [uid, raw] = await Promise.all([me(f), get(`${TR}/v2/trades/${tradeId}`, f)]), s = sides(raw, uid);
    if (!s) return { tradeId, raw, note: "Some items or Robux amounts of this trade could not be read, so it cannot be checked or accepted here. Open it on roblox.com." };
    const of = (i: Obj, type: string) => isObj(i.itemTarget) && i.itemTarget.itemType === type ? posInt(i.itemTarget.targetId) : null, asset = (i: Obj) => of(i, "Asset");
    const v = await rolimons([...s.mine.items, ...s.theirs.items].flatMap((i) => asset(i) ?? []), f);
    const sum = (list: (number | null)[]) => list.includes(null) ? null : (list as number[]).reduce((a, b) => a + b, 0); // one unknown makes the total unknown, never smaller
    const view = (o: Offer) => {
      const items = o.items.map((i) => { const assetId = asset(i); return { collectibleItemInstanceId: i.collectibleItemInstanceId, name: i.itemName, assetId, ...(assetId ? {} : { bundleId: of(i, "Bundle") }), serial: i.serialNumber, rap: num(i.recentAveragePrice), value: v.get(assetId ?? 0)?.value ?? null }; });
      return { userId: o.userId, robux: o.robux, items, totalRap: sum(items.map((i) => i.rap)), totalValue: sum(items.map((i) => i.assetId ? i.value ?? i.rap : null)) }; // Rolimons has no bundles, so nobody knows their value
    };
    return { tradeId, status: s.status, you: view(s.mine), them: view(s.theirs), accept: terms(s.mine, s.theirs) };
  },
  can_trade: (p, f) => get(posInt(p.userId) ? `${TR}/v2/users/${posInt(p.userId)}/can-trade-with` : `${TR}/v2/users/me/can-trade`, f),
  tradable_items: async (p, f) => get(`${TR}/v2/users/${await userOr(p, f)}/tradableItems${qs({ limit: clampLimit(p.limit, 50), cursor: p.cursor })}`, f),
  async values(p, f) {
    const ids = idList(p, "assetIds"); if (!ids.length) wrong("assetIds must list asset ids.");
    const v = await rolimons(ids, f);
    return { source: "Rolimons", items: ids.map((assetId) => ({ assetId, ...(v.get(assetId) ?? { value: null, rap: null, name: null }) })) };
  },
  value_settings_get: (_, f) => get(VALUE, f),
  value_settings_set(p, f) {
    const tradeValue = ["None", "Low", "Medium", "High"].indexOf(str(p.tradeValue)) + 1;
    return tradeValue ? write(p, f, "POST", VALUE, { tradeValue }) : wrong("tradeValue must be None, Low, Medium or High.");
  },
  decline, cancel: decline,
  async send(p, f) { const other = idOf(p, "userId"); twoStep(p); const uid = await me(f); return offer(p, f, deal(p, other, uid), uid, `${TR}/v2/trades/send`, "trade_send"); },
  async counter(p, f) { const t = await live(p, f); return offer(p, f, deal(p, t.theirs.userId, t.uid), t.uid, `${TR}/v2/trades/${t.id}/counter`, "trade_counter"); },
  async accept(p, f) {
    const { id: tradeId, mine, theirs } = await live(p, f), now = terms(mine, theirs), url = `${TR}/v1/trades/${tradeId}/accept`;
    const looking = p.dryRun === true && [p.give, p.get, p.robuxGive, p.robuxGet].every((x) => x === undefined), give = copies(p.give), want = copies(p.get);
    if (!looking && !(give && want && same(give, now.give) && same(want, now.get) && p.robuxGive === now.robuxGive && p.robuxGet === now.robuxGet))
      stop("trade_changed", "The trade is not what you expected. Nothing was accepted. Re-read it with get.", { live: now });
    if (p.dryRun === true) return dry("POST", url, {}, { tradeId, live: now });
    await write(p, f, "POST", url, {});
    return { accepted: true, tradeId };
  },
};
