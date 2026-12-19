// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-215.js:63-115 (E: id from /private-server/configure/<id> or ?privateServerId=, J: tolerant vip-server parse), 192-286 (k/O/R/j/C/S: PATCH bodies {name} {active} {friendsAllowed} {usersToRemove:[id]}), 380-403 (N: renewal costs Robux; 50 = name length and member cap); src/main-deferred/chunk-269.js:930-1060 (A/X: subscription {active, price}, status Expired / Active / Inactive, "Renews on / Ends on / Expired on" lines, price changed); src/main-1.js:56200-56300 (games v1 vip-servers schemas), 56590-56760 (GET/PATCH vip-servers/:id, /permissions, /subscription and their error codes)
// Private server overview (servers.privatePage, servers.privateManage): the pure part. No fetch, no DOM. DELIBERATELY CHANGED: no "add
// people" search, no join-link regeneration here (the server browser's psRegen already has it), no voice settings; every write is one
// button click and a confirm that states the exact change (content/privateServer.ts).
import { formatDate } from "./dateFormat";

export const NAME_MAX = 50;
const API = "https://games.roblox.com/v1/vip-servers/";

export type PsUser = { id: number; name: string; display: string };
export type Ps = {
  id: number; name: string; active: boolean; link: string; joinCode: string;
  game: { id: number; name: string; rootPlaceId: number };
  sub: { active: boolean; expired: boolean; expirationDate: string; price: number; canRenew: boolean; insufficient: boolean; priceChanged: boolean };
  friendsAllowed: boolean; users: PsUser[];
};

/** The private server id from the page URL (path form or ?privateServerId=), or null. */
export function psIdFromUrl(pathname: string, search: string): number | null {
  const fromPath = /^(?:\/[a-z]{2,3}(?:-[a-z]{2,3})?)?\/private-server\/configure\/(\d+)/i.exec(pathname)?.[1];
  const q = new URLSearchParams(search);
  const v = fromPath ?? q.get("privateServerId") ?? q.get("id");
  if (!v || !/^\d+$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
export const psUrl = (id: number) => API + id;

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown) => typeof v === "string" ? v : "";

/** GET vip-servers/{id} -> Ps, or null when the answer lacks the id, game root place, subscription or permissions (RoGold J). */
export function normalizePs(json: unknown): Ps | null {
  if (!obj(json)) return null;
  const g = json.game, sub = json.subscription, perm = json.permissions;
  const id = Number(json.id);
  if (!Number.isSafeInteger(id) || id <= 0 || !obj(g) || !obj(sub) || !obj(perm) || !obj(g.rootPlace)) return null;
  const root = Number(g.rootPlace.id);
  if (!Number.isSafeInteger(root)) return null;
  const users: PsUser[] = [];
  for (const u of Array.isArray(perm.users) ? perm.users : []) {
    if (!obj(u)) continue;
    const uid = Number(u.id);
    if (!Number.isSafeInteger(uid) || uid <= 0) continue;
    users.push({ id: uid, name: str(u.name), display: str(u.displayName) || str(u.name) });
  }
  const price = Number(sub.price);
  return {
    id, name: str(json.name), active: json.active === true, link: str(json.link), joinCode: str(json.joinCode),
    game: { id: Number(g.id) || 0, name: str(g.name), rootPlaceId: root },
    sub: { active: sub.active === true, expired: sub.expired === true, expirationDate: str(sub.expirationDate), price: Number.isFinite(price) && price > 0 ? price : 0,
      canRenew: sub.canRenew === true, insufficient: sub.hasInsufficientFunds === true, priceChanged: sub.hasPriceChanged === true },
    friendsAllowed: perm.friendsAllowed === true, users,
  };
}

/** Status pill (RoGold nr). */
export function psStatus(p: Ps): { label: string; tone: "neg" | "pos" | "muted" } {
  if (p.sub.expired) return { label: "Expired", tone: "neg" };
  return p.active ? { label: "Active", tone: "pos" } : { label: "Inactive", tone: "muted" };
}
/** The renewal line (RoGold ar). Free servers have no renewal. */
export function renewalLine(p: Ps, fmt: unknown): string {
  const d = formatDate(p.sub.expirationDate, fmt);
  if (p.sub.expired) return d ? `Expired on ${d}` : "Expired";
  if (p.sub.priceChanged) return "The price has changed. Renew to keep the server.";
  if (p.sub.price <= 0) return "Free private server";
  if (p.sub.active) return d ? `Renews on ${d}` : "Renews automatically";
  return d ? `Ends on ${d}` : "Renewal is off";
}
export const costsRobux = (p: Ps) => p.sub.price > 0 || p.sub.expired || p.sub.priceChanged; // RoGold N

export type Change =
  | { kind: "name"; name: string }
  | { kind: "active"; on: boolean }
  | { kind: "friends"; on: boolean }
  | { kind: "remove"; user: PsUser }
  | { kind: "renew"; on: boolean };

/** Why a change cannot be sent (shown instead of a confirm), or "". */
export function blocked(p: Ps, c: Change): string {
  if (c.kind === "name") {
    const n = c.name.trim();
    if (!n) return "Type a name first.";
    if (n.length > NAME_MAX) return `Names can be at most ${NAME_MAX} characters.`;
    if (n === p.name) return "That is already the name.";
  }
  if (c.kind === "active" && c.on && p.sub.expired) return "An expired server has to be renewed before it can be turned on.";
  if ((c.kind === "friends" || c.kind === "remove") && p.sub.expired) return "Renew the server before changing who can join.";
  if (c.kind === "renew" && c.on && !p.sub.canRenew) return "Roblox does not allow renewing this server right now.";
  return "";
}

export type Request = { url: string; method: "PATCH"; body: Record<string, unknown> };
/** The one PATCH for a change (RoGold's bodies). */
export function requestFor(p: Ps, c: Change): Request {
  switch (c.kind) {
    case "name": return { url: psUrl(p.id), method: "PATCH", body: { name: c.name.trim() } };
    case "active": return { url: psUrl(p.id), method: "PATCH", body: { active: c.on } };
    case "friends": return { url: psUrl(p.id) + "/permissions", method: "PATCH", body: { friendsAllowed: c.on } };
    case "remove": return { url: psUrl(p.id) + "/permissions", method: "PATCH", body: { usersToRemove: [c.user.id] } };
    case "renew": return { url: psUrl(p.id) + "/subscription", method: "PATCH", body: { active: c.on, price: p.sub.price } };
  }
}

/** Confirm wording: what changes, in plain words, plus the request. */
export function describe(p: Ps, c: Change, fmt: unknown): { title: string; lines: string[]; confirm: string; danger: boolean } {
  const server = `"${p.name || "Private server"}" (${p.game.name || "experience"})`;
  const req = requestFor(p, c);
  const tech = `PATCH ${req.url.replace("https://", "")} ${JSON.stringify(req.body)}`;
  const when = formatDate(p.sub.expirationDate, fmt);
  switch (c.kind) {
    case "name": return { title: "Rename this private server?", lines: [`${server}`, `New name: "${c.name.trim()}"`, tech], confirm: "Rename", danger: false };
    case "active": return c.on
      ? { title: "Turn this private server on?", lines: [server, "Players you allowed (and friends, if allowed) can join it again.", tech], confirm: "Turn on", danger: false }
      : { title: "Turn this private server off?", lines: [server, "Nobody can join it until you turn it back on. Players in it now are not removed by this.", tech], confirm: "Turn off", danger: true };
    case "friends": return c.on
      ? { title: "Let your friends join?", lines: [server, "All your friends can join this server without an invite.", tech], confirm: "Allow friends", danger: false }
      : { title: "Stop friends joining?", lines: [server, "Only the players on the list below (and the invite link) let people in.", tech], confirm: "Stop friends", danger: false };
    case "remove": return { title: `Remove ${c.user.display || c.user.name}?`, lines: [server, `@${c.user.name} can no longer join through the list.`, tech], confirm: "Remove", danger: true };
    case "renew": return c.on
      ? { title: "Turn renewal back on?", lines: [server, p.sub.expired ? `Roblox charges R$ ${p.sub.price.toLocaleString("en-US")} now to renew it.` : `Roblox charges R$ ${p.sub.price.toLocaleString("en-US")} every month${when ? `, next on ${when}` : ""}.`, tech], confirm: "Renew", danger: false }
      : { title: "Stop renewing this server?", lines: [server, when ? `It stays usable until ${when}, then stops.` : "It stops at the end of the paid period.", "No Robux are refunded.", tech], confirm: "Stop renewal", danger: true };
  }
}

/** The server after a change Roblox accepted (when its answer is not a full server object). */
export function applyChange(p: Ps, c: Change): Ps {
  switch (c.kind) {
    case "name": return { ...p, name: c.name.trim() };
    case "active": return { ...p, active: c.on };
    case "friends": return { ...p, friendsAllowed: c.on };
    case "remove": return { ...p, users: p.users.filter((u) => u.id !== c.user.id) };
    case "renew": return { ...p, sub: { ...p.sub, active: c.on } };
  }
}
