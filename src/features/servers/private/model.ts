// What can be changed on a private server: why not, the one request, and the words of the confirm. No page, no requests.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-215.js:192-286 (PATCH bodies), 380-403 (what costs Robux), 406-470 (quick options, new link); src/main-deferred/chunk-269.js:930-1060 (status and renewal lines); src/main-1.js:56590-56760 (addresses).
import { date, robux } from "../../../core/format";
import { NAME_MAX, normalizePs, psUrl, type Ps, type PsUser } from "./parse";
export { NAME_MAX, normalizePs, psUrl, type Ps, type PsUser };

/** /private-server/configure/<id>, or ?privateServerId=<id>. */
export function psIdFromUrl(path: string, search: string): number | null {
  const q = new URLSearchParams(search), v = /\/private-server\/configure\/(\d+)/i.exec(path)?.[1] ?? q.get("privateServerId") ?? q.get("id") ?? "";
  return /^\d+$/.test(v) && Number(v) > 0 && Number.isSafeInteger(Number(v)) ? Number(v) : null;
}
export const psStatus = (p: Ps): { label: string; tone: "neg" | "pos" | "muted" } => p.sub.expired ? { label: "Expired", tone: "neg" } : p.active ? { label: "Active", tone: "pos" } : { label: "Inactive", tone: "muted" };
export function renewalLine(p: Ps, format?: string): string {
  const { sub } = p, day = date(sub.expirationDate, format), on = (words: string, without = words) => day ? `${words} on ${day}` : without;
  if (sub.expired) return on("Expired");
  if (sub.priceChanged) return "The price has changed. Renew to keep the server.";
  if (sub.price === 0) return "Free private server";
  return sub.active ? on("Renews", "Renews automatically") : on("Ends", "Renewal is off");
}
/** A price Roblox did not say counts as one. */
export const costsRobux = (p: Ps): boolean => p.sub.price !== 0 || p.sub.expired || p.sub.priceChanged;

export type Change = { kind: "name"; name: string } | { kind: "active"; on: boolean } | { kind: "friends"; on: boolean } | { kind: "remove"; user: PsUser } | { kind: "renew"; on: boolean } | { kind: "link" };
/** Why it can't be sent, or "". */
export function blocked(p: Ps, c: Change): string {
  if (c.kind === "name") { const n = c.name.trim(); return !n ? "Type a name first." : n.length > NAME_MAX ? `Names can be at most ${NAME_MAX} characters.` : n === p.name ? "That is already the name." : ""; }
  if (c.kind === "active") return c.on && p.sub.expired ? "An expired server has to be renewed before it can be turned on." : "";
  if (c.kind === "renew") return !c.on ? "" : !p.sub.canRenew ? "Roblox does not allow renewing this server right now." : p.sub.insufficient ? "You don't have enough Robux to renew this server." : Number.isNaN(p.sub.price) ? "Roblox did not say the price, so nothing can be paid here." : "";
  return p.sub.expired ? "Renew the server before changing who can join." : "";
}
/** Renewing from now on, or right now: the change that can cost Robux. */
export const spends = (c: Change): boolean => c.kind === "renew" && c.on;

export type Request = { url: string; method: "PATCH"; body: Record<string, unknown> };
export function requestFor(p: Ps, c: Change): Request {
  const patch = (body: Record<string, unknown>, at = ""): Request => ({ url: psUrl(p.id) + at, method: "PATCH", body });
  switch (c.kind) {
    case "name": return patch({ name: c.name.trim() });
    case "active": return patch({ active: c.on });
    case "link": return patch({ newJoinCode: true });
    case "friends": return patch({ friendsAllowed: c.on }, "/permissions");
    case "remove": return patch({ usersToRemove: [c.user.id] }, "/permissions");
    case "renew": return patch({ active: c.on, ...(Number.isNaN(p.sub.price) ? {} : { price: p.sub.price }) }, "/subscription"); // stopping with an unknown price: none is made up
  }
}
/** Which server a question is about, in Roblox's words. A name Roblox did not send is its id. */
export const whichServer = (p: Ps): string => `${p.name.trim() ? `"${p.name}"` : `Private server ${p.id}`} (${p.game.name || (p.game.rootPlaceId > 0 ? `place ${p.game.rootPlaceId}` : `server ${p.id}`)})`;
/** The confirm. `lines` ends with the exact request. */
export function describe(p: Ps, c: Change, format?: string): { title: string; lines: string[]; confirm: string; danger: boolean } {
  const r = requestFor(p, c), day = date(p.sub.expirationDate, format), price = robux(p.sub.price);
  const cost = p.sub.price === 0 ? [] : [`Turning a paid server on again can cost Robux. ${p.sub.price > 0 ? `This one is ${price} a month.` : "Roblox did not say the price of this one."}`];
  const ask = (title: string, confirm: string, danger: boolean, ...words: string[]) => ({ title, confirm, danger, lines: [whichServer(p), ...words, `${r.method} ${r.url.replace("https://", "")} ${JSON.stringify(r.body)}`] });
  switch (c.kind) {
    case "name": return ask("Rename this private server?", "Rename", false, `New name: "${c.name.trim()}"`);
    case "active": return c.on ? ask("Turn this private server on?", "Turn on", false, "Players you allowed (and friends, if allowed) can join it again.", ...cost)
      : ask("Turn this private server off?", "Turn off", true, "Nobody can join it until you turn it back on. Players in it now are not removed by this.");
    case "friends": return c.on ? ask("Let your friends join?", "Allow friends", false, "All your friends can join this server without an invite.")
      : ask("Stop friends joining?", "Stop friends", false, "Only the players you allowed and people with the invite link can still get in.");
    case "remove": return ask(`Remove ${c.user.display || c.user.name}?`, "Remove", true, `@${c.user.name} can no longer join through the list.`);
    case "link": return ask("Create a new invite link?", "Create new link", true, "Anyone using the old link can no longer join with it, and you will have to share the new one.");
    case "renew": return c.on ? ask("Turn renewal back on?", "Renew", false, p.sub.expired ? `Roblox charges ${price} now to renew it.` : `Roblox charges ${price} every month${day ? `, next on ${day}` : ""}.`)
      : ask("Stop renewing this server?", "Stop renewal", true, day ? `It stays usable until ${day}, then stops.` : "It stops at the end of the paid period.", "No Robux are refunded.");
  }
}
/** The server after Roblox said yes, when its answer holds only a part. */
export function applyChange(p: Ps, c: Change): Ps {
  switch (c.kind) {
    case "name": return { ...p, name: c.name.trim() };
    case "active": return { ...p, active: c.on };
    case "friends": return { ...p, friendsAllowed: c.on };
    case "remove": return { ...p, users: p.users.filter((u) => u.id !== c.user.id) };
    case "link": return { ...p, link: "", joinCode: "" }; // the old one is dead, the new one is not known yet
    // paid: it runs again. The old end date is no longer true, so it goes instead of saying "Expired" and inviting a second payment
    case "renew": return { ...p, sub: { ...p.sub, active: c.on, ...(c.on ? { expired: false, priceChanged: false, ...(p.sub.expired ? { expirationDate: "" } : {}) } : {}) } };
  }
}
