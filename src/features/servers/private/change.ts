// The one way ROXTRA changes a private server: confirm, check again, send once, read what is true now.
// Every connection is passed in, so all of it runs in a test.
import { robux } from "../../../core/format";
import type { Outcome } from "../../../core/net";
import type { Gate, Payment, PayResult } from "../../catalog-buying/public";
import { applyChange, blocked, describe, normalizePs, requestFor, spends, whichServer, type Change, type Ps } from "./model";

export type IO = {
  /** The server as Roblox has it now, never from a cache. null: can't be read. */
  read(id: number): Promise<Ps | null>;
  confirm(d: ReturnType<typeof describe>): Promise<boolean>;
  /** Sends once, as `as`. */
  write(r: ReturnType<typeof requestFor>, as: number): Promise<Outcome<unknown>>;
  gate(): Promise<Gate>;
  /** Runs `run` while no other tab renews this server. null: one does, and nothing ran. */
  alone<T>(id: number, run: () => Promise<T>): Promise<T | null>;
  /** The setting is still on and the view still open. */
  allowed(): boolean;
};
/** cancelled: the user said no. `server`: what is true now, as far as we know. */
export type Result = { state: "cancelled" | "done" | "refused" | "unknown"; text: string; server: Ps | null };

export const WHY: Record<Extract<Outcome<unknown>, { state: "refused" }>["why"], string> = {
  cancelled: "Nothing was changed.", account: "You are no longer logged in to the same Roblox account. Nothing was changed.", unchecked: "Couldn't check who is logged in. Try again.",
  rate: "Roblox is limiting requests. Try again in a few minutes.", challenge: "Roblox wants to check that it is you. Make this change on Roblox's own page.", answer: "Roblox did not accept the change. Nothing was changed.",
};
const UNCLEAR = "No clear answer from Roblox, so this may have worked.";
const same = (a: Ps, b: Ps): boolean => Object.is(a.sub.price, b.sub.price) && a.sub.expired === b.sub.expired && a.sub.active === b.sub.active && a.sub.priceChanged === b.sub.priceChanged;
const renewed = (x: Ps | null): x is Ps => !!x && x.sub.active && !x.sub.expired;
/** The server as Roblox has it now. Renewed: a payment that was open before this was asked went through. It is over, and nobody is asked to pay it again.
 *  One that started while Roblox answered is not proven by that answer. */
async function look(io: IO, id: number, as: number): Promise<Ps | null> {
  const gate = await io.gate().catch(() => null), open = await gate?.open(as, "ps_renew", String(id)).catch(() => null);
  const now = await io.read(id).catch(() => null);
  if (gate && open && renewed(now)) await gate.proven(as, open).catch(() => {}); // not written down: it stays open, the safe side
  return now;
}

/** `seen`: the server the user is looking at. `as`: the account it was read for. */
export async function changeServer(io: IO, seen: Ps, c: Change, as: number): Promise<Result> {
  const end = (state: Result["state"], text: string, server: Ps | null = null): Result => ({ state, text, server });
  let p = seen;
  const since = Date.now(); // before the reading behind the confirm: a renewal paid after this, in any tab, stops this one
  if (spends(c) || (c.kind === "active" && c.on)) { // both can cost Robux: the price in the confirm is Roblox's price of this moment
    const now = await look(io, seen.id, as);
    if (!now) return end("refused", "Couldn't read the price. Nothing was paid.");
    if (spends(c) && renewed(now)) return end("done", "This server is already renewed. Nothing was paid now.", now);
    p = now;
  }
  const unsure = c.kind !== "active" || !c.on ? "" : p.sub.priceChanged ? "changed this server's price" : Number.isNaN(p.sub.price) ? "didn't say what this server costs" : ""; // as in bulk.ts: no price was agreed to
  const no = blocked(p, c) || (unsure && `Roblox ${unsure}, so it was not turned on. Do that on Roblox's own page.`);
  if (no) return end("refused", no, p);
  if (!await io.confirm(describe(p, c))) return end("cancelled", "", p);
  if (!io.allowed()) return end("cancelled", "", p);
  const exact = async (): Promise<Result | null> => { // the dialog may have been open for an hour
    const now = await look(io, p.id, as);
    if (!now) return end("refused", "Couldn't read the price again. Nothing was paid.", p);
    return same(now, p) ? null : end("refused", "The price or the server changed while you were looking. Nothing was paid. Check it and try again.", now);
  };
  if (spends(c)) return renew(io, p, c, as, since, end, exact);
  const changed = c.kind === "active" && c.on ? await exact() : null;
  if (changed) return changed;

  const r = await io.write(requestFor(p, c), as);
  if (r.state === "refused") return end("refused", WHY[r.why], p);
  if (r.state === "unknown") {
    const now = await io.read(p.id).catch(() => null);
    return end("unknown", `${UNCLEAR} ${now ? "This is what Roblox shows now." : io.allowed() ? "Reload the page to see." : "Open the server's settings to see."}`, now ?? p);
  }
  // Roblox answers with the whole server or with the changed part
  const server = normalizePs(r.value) ?? applyChange(p, c);
  return end("done", c.kind === "link" ? "New link created. The old one no longer works." : "Saved.", c.kind === "link" && !server.link ? await io.read(p.id).catch(() => null) ?? server : server);
}

async function renew(io: IO, p: Ps, c: Change, as: number, since: number, end: (s: Result["state"], t: string, p?: Ps | null) => Result, exact: () => Promise<Result | null>): Promise<Result> {
  let gate: Gate;
  try { gate = await io.gate(); } catch (e) { return end("refused", e instanceof Error ? e.message : "Renewing is not possible right now. Nothing was paid.", p); }
  const just = p.sub.expired && await gate.paid(as, "ps_renew", String(p.id)).catch(() => null); // `since` stops only what was paid after the question was opened
  if (just === null) return end("refused", "Couldn't read your earlier payments. Nothing was paid.", p);
  if (just) return end("refused", "You renewed this a moment ago. Roblox can take a few minutes to show it. Nothing was paid now.", applyChange(p, c));
  const order = { viewer: as, kind: "ps_renew" as const, target: String(p.id), name: p.name, price: p.sub.price, since, answer: "status" as const, request: () => ({ ...requestFor(p, c), collectible: false as const }) };
  // read again and pay as one step: no other tab can renew in between. If the page took that lock away, `since` still stops it in the payment record
  const attempt = async (again?: Payment): Promise<Result | PayResult> =>
    await io.alone(p.id, async () => await exact() ?? await gate.pay(order, again ? { again } : {})) ?? end("refused", "Another tab is renewing this server right now. Nothing was paid here.", p);
  let r = await attempt();
  if ("state" in r) return r;
  if (r.kind === "open") { // an earlier try never got a clear answer. Roblox shows the server is not renewed, and only the user may pay again
    const again = await io.confirm({ title: "Pay again?", confirm: "Pay again", danger: true, lines: [whichServer(p), `An earlier renewal got no clear answer. Roblox still shows this server as not renewed. Check your transactions first: paying again could charge ${robux(p.sub.price)} twice.`] });
    if (!again || !io.allowed()) return end("cancelled", "", p);
    r = await attempt(r.payment);
    if ("state" in r) return r;
  }
  if (r.kind === "refused" && r.code !== "Paid") return end("refused", r.message, p);
  const now = await look(io, p.id, as);
  if (r.kind === "refused") return end("refused", r.message, renewed(now) ? now : applyChange(p, c)); // another tab paid: never show it as expired
  if (r.kind === "bought") return end("done", "Renewed.", renewed(now) ? now : applyChange(p, c));
  if (renewed(now)) return end("done", "Renewed.", now);
  return end("unknown", `${UNCLEAR} Check your transactions before you try again.`, now ?? p);
}
