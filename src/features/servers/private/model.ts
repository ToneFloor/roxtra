// What can be changed on one private server: why not, the request that does it, the question before it, and the server after a yes.
import { date, robux } from "../../../core/format";
import { asId, NAME_MAX, psUrl, type Ps, type PsUser } from "./parse";
export { NAME_MAX, normalizePs, psUrl, type Ps, type PsUser } from "./parse";

export type Change =
  | { kind: "name"; name: string } | { kind: "active"; on: boolean } | { kind: "friends"; on: boolean }
  | { kind: "remove"; user: PsUser } | { kind: "renew"; on: boolean } | { kind: "link" };

/** The server's id in the address of Roblox's page for it. A language can stand in front of the path. */
export function psIdFromUrl(path: string, search: string): number | null {
  const [, page, step, id] = path.replace(/^\/[a-z-]{2,7}(?=\/private-server\/)/i, "").toLowerCase().split("/"), query = new URLSearchParams(search);
  if (page !== "private-server" || step !== "configure") return null;
  return asId([id, query.get("privateServerId"), query.get("id")].find(Boolean)) || null;
}

export const psStatus = (p: Ps): { label: "Active" | "Inactive" | "Expired"; tone: "good" | "neutral" | "bad" } =>
  p.sub.expired ? { label: "Expired", tone: "bad" } : p.active ? { label: "Active", tone: "good" } : { label: "Inactive", tone: "neutral" };

/** A few words: it stands on small cards too. */
export function renewalLine({ sub: s }: Ps, format?: string): string {
  const day = date(s.expirationDate, format), dated = (words: string, without: string) => day ? `${words} ${day}` : without;
  if (s.expired) return dated("Expired on", "Expired");
  if (s.priceChanged) return "New price: ends unless you renew";
  if (s.price === 0) return "Free, no renewal needed";
  return s.active ? dated("Renews on", "Renews by itself") : dated("Ends on", "Renewal is off");
}

/** An unknown price counts as costing. */
export const costsRobux = ({ sub }: Ps): boolean => sub.price !== 0 || sub.expired || sub.priceChanged;
/** These go through the payment gate in change.ts, never through the plain request. */
export const spends = (c: Change): boolean => c.kind === "renew" && c.on;

/** Why this change can't be made, or "". */
export function blocked(p: Ps, c: Change): string {
  const { sub } = p;
  if (c.kind === "name") {
    const name = c.name.trim();
    return !name ? "Enter a name" : name.length > NAME_MAX ? `A name can have at most ${NAME_MAX} letters` : name === p.name ? "That is already its name" : "";
  }
  if (c.kind === "renew") {
    if (!c.on) return "";
    return !sub.canRenew ? "Roblox doesn't allow renewing this server right now" : sub.insufficient ? "You don't have enough Robux to renew this server"
      : Number.isNaN(sub.price) ? "Roblox didn't say the price, so it can't be renewed here" : "";
  }
  if (!sub.expired || (c.kind === "active" && !c.on)) return "";
  return "This server has expired. Renew it first.";
}

/** Where a change goes below the server's own address. The others go to that address itself. */
const BELOW: Partial<Record<Change["kind"], string>> = { friends: "/permissions", remove: "/permissions", renew: "/subscription" };
function bodyOf({ sub: { price } }: Ps, c: Change): Record<string, unknown> {
  if (c.kind === "name") return { name: c.name.trim() };
  if (c.kind === "link") return { newJoinCode: true };
  if (c.kind === "remove") return { usersToRemove: [c.user.id] };
  if (c.kind === "friends") return { friendsAllowed: c.on };
  return c.kind === "active" || Number.isNaN(price) ? { active: c.on } : { active: c.on, price }; // an unknown price is left out, never made up
}
/** The payment record reads these addresses and bodies: no field more. */
export function requestFor(p: Ps, c: Change): { url: string; method: "PATCH"; body: Record<string, unknown> } {
  return { url: `${psUrl(p.id)}${BELOW[c.kind] ?? ""}`, method: "PATCH", body: bodyOf(p, c) };
}

/** The server and its game in Roblox's words, with ids for names Roblox did not send. */
export function whichServer(p: Ps): string {
  const name = p.name.trim(), game = p.game.name.trim(), place = p.game.rootPlaceId;
  const where = game ? ` in "${game}"` : place ? ` in the game with place ID ${place}` : name ? ` (server ID ${p.id})` : "";
  return `Private server ${name ? `"${name}"` : `with ID ${p.id}`}${where}`;
}

/** The title, the word on the button, and what the change means. */
function question(p: Ps, c: Change, day: string): [title: string, confirm: string, ...means: string[]] {
  const { sub } = p, price = robux(sub.price);
  if (c.kind === "name") return ["Give this server a new name?", "Rename", `New name: ${c.name.trim()}`];
  if (c.kind === "link") return ["Create a new invite link?", "New link", "The old link stops working. You have to share the new one with everyone who should join."];
  if (c.kind === "remove") {
    const name = c.user.name.trim(), who = c.user.display.trim() || name || `player ${c.user.id}`;
    return [`Remove ${who}?`, "Remove", `${who}${name ? ` (@${name})` : ""} is taken off the allowed players and can't join through that list any more.`];
  }
  if (c.kind === "friends") return c.on ? ["Let all your friends join?", "Allow friends", "All your friends can join without an invite."]
    : ["Stop letting all your friends join?", "Disallow friends", "Only allowed players and people with the invite link can join."];
  if (c.kind === "active") {
    if (!c.on) return ["Do you want to turn this server off?", "Turn off", "Nobody can join until you turn it on again. Players who are inside now can stay."];
    const cost = sub.price === 0 ? [] : [`This can cost Robux: the price is ${price} a month.`];
    return ["Do you want to turn this server on?", "Turn on", `Allowed players${p.friendsAllowed ? " and your friends" : ""} can join again.`, ...cost];
  }
  if (!c.on) return ["Stop renewal?", "Stop renewal", sub.expired ? "This server has already expired. It won't renew by itself." : `The server stays usable until ${day || "the end of the paid time"}.`, "Robux you already paid don't come back."];
  return sub.expired ? ["Renew this private server?", "Renew", `${price} is taken from your account now, and again every month until you stop renewal.`]
    : ["Turn on renewal?", "Start renewal", `${price} is taken from your account every month, starting ${day ? `on ${day}` : "on the next renewal date"}.`];
}
/** Someone loses something by it: a way in, or the renewal. Friends can be let in again with one press. */
const harsh = (c: Change): boolean => c.kind === "remove" || c.kind === "link" || ((c.kind === "active" || c.kind === "renew") && !c.on);

/** The question before a change. io.ts hides lines in streamer mode by their place: a player's name only in "remove", a server's name only in the first line or a rename. */
export function describe(p: Ps, c: Change, format?: string): { title: string; lines: string[]; confirm: string; danger: boolean } {
  const [title, confirm, ...means] = question(p, c, date(p.sub.expirationDate, format)), { method, url, body } = requestFor(p, c);
  return { title, confirm, danger: harsh(c), lines: [whichServer(p), ...means, [method, url.slice("https://".length), JSON.stringify(body)].join(" ")] };
}

/** What Roblox's yes changes on the server. */
function changed({ sub, users }: Ps, c: Change): Partial<Ps> {
  if (c.kind === "renew") {
    if (!c.on) return { sub: { ...sub, active: false } };
    const after = { ...sub, active: true, expired: false, priceChanged: false }; // just paid: never expired, that invites a second payment
    if (sub.expired) after.expirationDate = "";
    return { sub: after };
  }
  if (c.kind === "link") return { link: "", joinCode: "" }; // the old one is dead, the new one not known yet
  if (c.kind === "remove") return { users: users.filter(({ id }) => id !== c.user.id) };
  if (c.kind === "name") return { name: c.name.trim() };
  return c.kind === "active" ? { active: c.on } : { friendsAllowed: c.on };
}
/** The server after Roblox said yes, for answers that hold only the changed part. */
export const applyChange = (p: Ps, c: Change): Ps => ({ ...p, ...changed(p, c) });
