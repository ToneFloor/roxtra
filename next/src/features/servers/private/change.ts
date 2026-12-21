// The one way ROXTRA changes a private server: confirm, check again, send once, read what is true now.
// Every connection is passed in, so all of it runs in a test.
import type { Outcome } from "../../../core/net";
import type { Gate, Payment, PayResult } from "../../catalog-buying/public";
import { applyChange, blocked, describe, normalizePs, requestFor, spends, type Change, type Ps } from "./model";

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

const WHY: Record<Extract<Outcome<unknown>, { state: "refused" }>["why"], string> = {
  cancelled: "Nothing was changed.", account: "Your Roblox account changed. Nothing was changed.", unchecked: "Could not check who is signed in. Nothing was changed.",
  rate: "Roblox asks you to wait a few minutes before changing this server again.", challenge: "Roblox wants to check that it is you. Make this change on Roblox's own page.", answer: "Roblox did not accept the change. Nothing was changed.",
};
const UNCLEAR = "No clear answer from Roblox, so this may have worked.";
const same = (a: Ps, b: Ps): boolean => a.sub.price === b.sub.price && a.sub.expired === b.sub.expired && a.sub.active === b.sub.active;

/** `seen`: the server the user is looking at. `as`: the account it was read for. */
export async function changeServer(io: IO, seen: Ps, c: Change, as: number): Promise<Result> {
  const end = (state: Result["state"], text: string, server: Ps | null = null): Result => ({ state, text, server });
  let p = seen;
  const since = Date.now(); // before the reading behind the confirm: a renewal paid after this, in any tab, stops this one
  if (spends(c)) { // the price in the confirm is Roblox's price of this moment
    const now = await io.read(seen.id).catch(() => null);
    if (!now) return end("refused", "Could not read the price. Nothing was paid.");
    p = now;
  }
  const no = blocked(p, c);
  if (no) return end("refused", no, p);
  if (!await io.confirm(describe(p, c))) return end("cancelled", "", p);
  if (!io.allowed()) return end("cancelled", "", p);
  if (spends(c)) return renew(io, p, c, as, since, end);

  const r = await io.write(requestFor(p, c), as);
  if (r.state === "refused") return end("refused", WHY[r.why], p);
  if (r.state === "unknown") {
    const now = await io.read(p.id).catch(() => null);
    return end("unknown", now ? `${UNCLEAR} This is what Roblox shows now.` : `${UNCLEAR} Reload the page to see.`, now ?? p);
  }
  // Roblox answers with the whole server or with the changed part
  const server = normalizePs(r.value) ?? applyChange(p, c);
  return end("done", c.kind === "link" ? "New link created. The old one no longer works." : "Saved.", c.kind === "link" && !server.link ? await io.read(p.id).catch(() => null) ?? server : server);
}

async function renew(io: IO, p: Ps, c: Change, as: number, since: number, end: (s: Result["state"], t: string, p?: Ps | null) => Result): Promise<Result> {
  let gate: Gate;
  try { gate = await io.gate(); } catch (e) { return end("refused", e instanceof Error ? e.message : "Renewing is not possible right now. Nothing was paid.", p); }
  const target = String(p.id), renewed = (x: Ps | null) => !!x && x.sub.active && !x.sub.expired;
  const exact = async (): Promise<Result | null> => { // the dialog may have been open for an hour
    const now = await io.read(p.id).catch(() => null);
    if (!now) return end("refused", "Could not read the price again. Nothing was paid.", p);
    return same(now, p) ? null : end("refused", "The price or the server changed while you were looking. Nothing was paid. Check it and try again.", now);
  };
  const order = { viewer: as, kind: "ps_renew" as const, target, name: p.name, price: p.sub.price, since, answer: "status" as const, request: () => ({ ...requestFor(p, c), collectible: false as const }) };
  // read again and pay as one step: no other tab can renew in between. If the page took that lock away, `since` still stops it in the payment record
  const attempt = async (again?: Payment): Promise<Result | PayResult> =>
    await io.alone(p.id, async () => await exact() ?? await gate.pay(order, again ? { again } : {})) ?? end("refused", "Another tab is renewing this server right now. Nothing was paid here.", p);
  let r = await attempt();
  if ("state" in r) return r;
  if (r.kind === "open") { // an earlier try never got a clear answer. Roblox shows the server is not renewed, and only the user may pay again
    const again = await io.confirm({ title: "Pay again?", confirm: "Pay again", danger: true, lines: [`"${p.name || "Private server"}"`, `An earlier renewal got no clear answer. Roblox still shows this server as not renewed. Check your transactions first: paying again could charge R$ ${p.sub.price.toLocaleString("en-US")} twice.`] });
    if (!again || !io.allowed()) return end("cancelled", "", p);
    r = await attempt(r.payment);
    if ("state" in r) return r;
  }
  if (r.kind === "refused" && r.code !== "Paid") return end("refused", r.message, p);
  const now = await io.read(p.id).catch(() => null);
  if (r.kind === "refused") return end("refused", r.message, renewed(now) ? now : applyChange(p, c)); // another tab paid: never show it as expired
  if (r.kind === "bought") return end("done", "Renewed.", renewed(now) ? now : applyChange(p, c));
  if (renewed(now)) { // Roblox itself shows that it went through
    try { const open = await gate.open(as, "ps_renew", target); if (open) await gate.proven(as, open); } catch { /* it stays open: the safe side */ }
    return end("done", "Renewed.", now);
  }
  return end("unknown", `${UNCLEAR} Check your transactions before you try again.`, now ?? p);
}
