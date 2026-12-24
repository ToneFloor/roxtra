// roxtra_private_servers.
import { host } from "../../worker/host";
import { type Fetch, request } from "../../worker/roblox";
import { priceGuard, priorSpend, type Spend, spend } from "../../worker/spend";
import { isObj, type Obj, posInt, qs, robux } from "../../worker/value";
import { check, dry, get, idList, idOf, me, reads, send, stop, str, type Tools, twoStep, wrong } from "../kit";
import { NAME_MAX, privateServer } from "./read";

const GAMES = "https://games.roblox.com/v1";
const at = (p: Obj): string => `${GAMES}/vip-servers/${idOf(p, "privateServerId")}`;
const nameOf = (v: unknown): string | null => { const n = str(v).trim(); return n && n.length <= NAME_MAX ? n : null; };
const PER_REQUEST = 50; // Roblox takes this many people each way at once
/** Turn on a server, or its renewal, that costs Robux: through the record, so nothing is paid twice and a guest's limit counts it. `on`: it is on already. */
async function turnOn(p: Obj, f: Fetch, what: Omit<Spend, "uid" | "target">, on: boolean, url: string, body: Obj): Promise<Obj> {
  const renew = what.kind === "ps_renew", extra = { [renew ? "renewalPrice" : "monthlyPrice"]: what.quote };
  const code = twoStep(p), s: Spend = { ...what, uid: await me(f), target: String(posInt(p.privateServerId)) };
  const prior = await priorSpend(s, p, async () => on ? { active: true } : null); if (prior) return prior;
  if (on && !renew) return send(p, f, "PATCH", url, body); // nothing to pay. A renewal that is on can still get a new price
  const other = await priorSpend({ ...s, kind: renew ? "ps_on" : "ps_renew" }, p); if (other) return other; // a lost answer about this server holds back both ways to pay for it
  check(priceGuard(what.quote, p.expectedPrice, renew ? "renewal price" : "monthly price", p.dryRun));
  if (p.dryRun === true) return dry("PATCH", url, body, extra);
  const x = await spend(s, p, () => request(url, { method: "PATCH", body, ...code }, f));
  return x.ok ? { done: true, ...extra, result: x.r.data } : x;
}

export const servers: Tools[string] = {
  list_game: reads((p) => `${GAMES}/games/${idOf(p, "placeId")}/private-servers${qs({ limit: 100, cursor: p.cursor })}`),
  list_mine: reads((p) => `${GAMES}/private-servers/my-private-servers${qs({ privateServersTab: p.tab === 1 ? 1 : 0, itemsPerPage: 25, cursor: p.cursor })}`),
  async get(p, f) { const raw = await get(at(p), f); return { server: privateServer(raw), raw }; },
  async update(p, f) {
    const since = Date.now(), url = at(p), body: Obj = {};
    if (p.name !== undefined) body.name = nameOf(p.name) ?? wrong(`name must be 1-${NAME_MAX} characters.`);
    if (p.active !== undefined) body.active = typeof p.active === "boolean" ? p.active : wrong("active must be true or false.");
    if (!Object.keys(body).length) return wrong("Give name and/or active.");
    if (body.active === true) { // turning a paid server on again can cost Robux
      const ps = privateServer(await get(url, f)) ?? stop("bad_response", "Could not read this private server.");
      if (ps.sub.price !== 0) return turnOn(p, f, { since, kind: "ps_on", quote: ps.sub.price, check: "roxtra_private_servers get (active) and roxtra_wallet transactions (transactionType Purchase)." }, ps.active, url, body);
    }
    return send(p, f, "PATCH", url, body);
  },
  rotate_link: (p, f) => send(p, f, "PATCH", at(p), { newJoinCode: true }),
  /** Longer lists go in several requests: everybody or an error that says who is done. */
  async access(p, f) {
    const url = `${at(p)}/permissions`, add = idList(p, "usersToAdd"), remove = idList(p, "usersToRemove"), bodies: Obj[] = [];
    for (let i = 0; i === 0 || i < Math.max(add.length, remove.length); i += PER_REQUEST) bodies.push({
      ...(i === 0 && typeof p.friendsAllowed === "boolean" ? { friendsAllowed: p.friendsAllowed } : {}),
      ...(p.usersToAdd !== undefined && (i === 0 || add.length > i) ? { usersToAdd: add.slice(i, i + PER_REQUEST) } : {}),
      ...(p.usersToRemove !== undefined && (i === 0 || remove.length > i) ? { usersToRemove: remove.slice(i, i + PER_REQUEST) } : {}),
    });
    if (!Object.keys(bodies[0]!).length) wrong("Give friendsAllowed, usersToAdd or usersToRemove.");
    if (bodies.length === 1) return send(p, f, "PATCH", url, bodies[0]);
    if (p.dryRun === true) return { dryRun: true, method: "PATCH", url, requests: bodies };
    for (const [i, body] of bodies.entries()) try { await send(p, f, "PATCH", url, body); } catch (e) {
      const why = isObj(e) ? e : { code: "error", error: "The request failed." };
      return { ok: false, code: why.code, error: `${str(why.error)} ${i} of ${bodies.length} parts of the list were applied before that.`, details: { added: add.slice(0, i * PER_REQUEST), removed: remove.slice(0, i * PER_REQUEST), cause: why.details } };
    }
    return { done: true, requests: bodies.length, added: add.length, removed: remove.length };
  },
  /** Renewal on: spends the live price each period. Off: spends nothing. */
  async subscription(p, f) {
    const since = Date.now(), url = `${at(p)}/subscription`, { active } = p; if (typeof active !== "boolean") return wrong("active must be true or false.");
    const ps = privateServer(await get(at(p), f)) ?? stop("bad_response", "Could not read this private server.");
    const price = ps.sub.price ?? stop("price_unknown", "Could not read the renewal price. Nothing was changed.");
    const body = { active, price };
    if (!active) return send(p, f, "PATCH", url, body, { renewalPrice: price });
    if (ps.sub.expired && await host().ledger.paid({ uid: await me(f), kind: "ps_renew", target: String(posInt(p.privateServerId)) })) // as in servers/private/change.ts
      return stop("paid_meanwhile", "This server was renewed a moment ago. Roblox can take a few minutes to show it. Nothing was paid now. Read it again in 10 minutes before another try.");
    return turnOn(p, f, { since, kind: "ps_renew", quote: price, check: "roxtra_private_servers get (subscription) and roxtra_wallet transactions (transactionType Purchase)." }, ps.sub.active && !ps.sub.expired, url, body);
  },
  async create(p, f) {
    const universe = posInt(p.universeId), name = nameOf(p.name), price = robux(p.expectedPrice), dryRun = p.dryRun === true;
    if (!universe || !name || (price === null && !(dryRun && p.expectedPrice === undefined))) return wrong(`Give universeId, name (1-${NAME_MAX} characters) and expectedPrice.`);
    const code = twoStep(p), s: Spend = { uid: await me(f), since: Date.now(), kind: "ps_create", target: `${universe}:${name}`, check: "roxtra_private_servers list_mine (a server with this name) and roxtra_wallet transactions (transactionType Purchase)." };
    const prior = await priorSpend(s, p); if (prior) return prior;
    // Roblox shows a buyer no price to read again, so its own expectedPrice check is the guard.
    const url = `${GAMES}/games/vip-servers/${universe}`, body = { name, expectedPrice: price, isPurchaseConfirmed: true };
    if (dryRun) return dry("POST", url, body, price === null ? { note: "ROXTRA cannot read this price. Look at the Servers tab of the experience and pass it as expectedPrice; Roblox refuses a different one." } : {});
    const x = await spend({ ...s, quote: price }, p, (idempotencyKey) => request(url, { method: "POST", body: { ...body, idempotencyKey }, ...code }, f));
    if (!x.ok) return x;
    return { ...(isObj(x.r.data) && posInt(x.r.data.vipServerId) ? { done: true, pricePaid: price } : { agreedPrice: price, note: "Roblox did not name the new server. Check list_mine before another try." }), result: x.r.data };
  },
};
