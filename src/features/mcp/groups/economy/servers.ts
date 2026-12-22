// roxtra_private_servers.
import { type Fetch, request } from "../../worker/roblox";
import { priceGuard, priorSpend, type Spend, spend } from "../../worker/spend";
import { isObj, type Obj, posInt, qs, robux } from "../../worker/value";
import { check, dry, get, idList, idOf, me, reads, send, stop, str, type Tools, twoStep, wrong } from "../kit";
import { NAME_MAX, privateServer } from "./read";

const GAMES = "https://games.roblox.com/v1";
const at = (p: Obj): string => `${GAMES}/vip-servers/${idOf(p, "privateServerId")}`;
const nameOf = (v: unknown): string | null => { const n = str(v).trim(); return n && n.length <= NAME_MAX ? n : null; };
const PER_REQUEST = 50; // Roblox takes this many people each way at once

export const servers: Tools[string] = {
  list_game: reads((p) => `${GAMES}/games/${idOf(p, "placeId")}/private-servers${qs({ limit: 100, cursor: p.cursor })}`),
  list_mine: reads((p) => `${GAMES}/private-servers/my-private-servers${qs({ privateServersTab: p.tab === 1 ? 1 : 0, itemsPerPage: 25, cursor: p.cursor })}`),
  async get(p, f) { const raw = await get(at(p), f); return { server: privateServer(raw), raw }; },
  update(p, f) {
    const url = at(p), body: Obj = {};
    if (p.name !== undefined) body.name = nameOf(p.name) ?? wrong(`name must be 1-${NAME_MAX} characters.`);
    if (p.active !== undefined) body.active = typeof p.active === "boolean" ? p.active : wrong("active must be true or false.");
    return Object.keys(body).length ? send(p, f, "PATCH", url, body) : wrong("Give name and/or active.");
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
    const raw = await get(at(p), f), ps = privateServer(raw) ?? stop("bad_response", "Could not read this private server.");
    const price = robux(((raw as Obj).subscription as Obj).price) ?? stop("price_unknown", "Could not read the renewal price. Nothing was changed."); // privateServer turns a missing price into 0
    const body = { active, price }, extra = { renewalPrice: price };
    if (!active) return send(p, f, "PATCH", url, body, extra);
    const code = twoStep(p), s: Spend = { uid: await me(f), since, kind: "ps_renew", target: String(posInt(p.privateServerId)), quote: price, check: "roxtra_private_servers get (subscription) and roxtra_wallet transactions (transactionType Purchase)." };
    const prior = await priorSpend(s, p, async () => ps.sub.active === true ? { active: true } : null); if (prior) return prior;
    check(priceGuard(price, p.expectedPrice, "renewal price", p.dryRun));
    if (p.dryRun === true) return dry("PATCH", url, body, extra);
    const x = await spend(s, p, () => request(url, { method: "PATCH", body, ...code }, f));
    return x.ok ? { done: true, ...extra, result: x.r.data } : x;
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
