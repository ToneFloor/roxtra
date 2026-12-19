// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:54975-55015 (trusted-friends status enum, accept/decline endpoints), src/main-deferred/chunk-276.js:9183-9230 (add/accept/remove/pending states), 9262-9295 (send/accept/remove endpoints), 13420-13475 + 13640-13690 + 15190-15260 (labels, outcome wording, remove warning)
// Trusted friend actions on a friend's profile (setting friends.trusted, default OFF, acts on the account).
// The model is pure (unit tested in test/unit/trustedfriends.test.mjs); the four writes go through `runAction`, which re-reads the LIVE status
// right before sending and sends only when that status still allows the action. RoGold read the state from the profile-platform POST;
// ROXTRA uses the plain GET status route from the same RoGold schema (one read, no POST to read).
import { rbx } from "./api";

export type TrustStatus = "NotFriends" | "Friends" | "RequestSent" | "RequestReceived" | "TrustedFriends";
export type TrustAction = "add" | "accept" | "decline" | "remove";
const STATUSES: TrustStatus[] = ["NotFriends", "Friends", "RequestSent", "RequestReceived", "TrustedFriends"];

/** `{status}` from friends/v1/my/trusted-friends/{id}/status. Anything else (shape change, numeric enum) is null: show nothing. */
export function parseTrustStatus(json: unknown): TrustStatus | null {
  const s = (json as { status?: unknown } | null)?.status;
  return typeof s === "string" && (STATUSES as string[]).includes(s) ? (s as TrustStatus) : null;
}

/** Which actions a status allows. NotFriends and RequestSent offer none (Roblox has no "cancel trusted request" route in RoGold's set). */
export function actionsFor(st: TrustStatus | null): TrustAction[] {
  switch (st) {
    case "Friends": return ["add"];
    case "RequestReceived": return ["accept", "decline"];
    case "TrustedFriends": return ["remove"];
    default: return [];
  }
}

/** Button and chip text per status (RoGold's wording). */
export function statusLabel(st: TrustStatus | null): string {
  switch (st) {
    case "Friends": return "Add trusted friend";
    case "RequestSent": return "Trusted request sent";
    case "RequestReceived": return "Wants to be trusted friends";
    case "TrustedFriends": return "Trusted friend";
    default: return "";
  }
}

const PATH: Record<TrustAction, string> = {
  add: "send-trusted-friend-request", accept: "accept-trusted-friend-request",
  decline: "decline-trusted-friend-request", remove: "remove-trusted-friend",
};
export const actionUrl = (uid: number, a: TrustAction): string => `https://friends.roblox.com/v1/users/${uid}/${PATH[a]}`;
export const statusUrl = (uid: number): string => `https://friends.roblox.com/v1/my/trusted-friends/${uid}/status`;

/** Status after a successful action (RoGold's optimistic update). */
export const afterAction = (a: TrustAction): TrustStatus => (a === "add" ? "RequestSent" : a === "accept" ? "TrustedFriends" : "Friends");

/** Confirm text for one action. `name` is the profile's shown name. */
export function confirmText(a: TrustAction, name: string): { title: string; body: string; confirm: string; danger: boolean } {
  switch (a) {
    case "add": return { title: `Send ${name} a trusted friend request?`, body: "They have to accept it before you become trusted friends.", confirm: "Send request", danger: false };
    case "accept": return { title: `Accept ${name} as a trusted friend?`, body: "You become trusted friends right away.", confirm: "Accept", danger: false };
    case "decline": return { title: `Decline ${name}'s trusted friend request?`, body: "You stay friends. They can send a new request later.", confirm: "Decline", danger: true };
    case "remove": return { title: `Remove ${name} as a trusted friend?`, body: `${name} will stay your friend, but no longer as a trusted friend. Making them trusted again takes a new request that they have to accept.`, confirm: "Remove", danger: true };
  }
}

export const doneText = (a: TrustAction, name: string): string =>
  a === "add" ? `Trusted friend request sent to ${name}` : a === "accept" ? `${name} is now a trusted friend`
    : a === "decline" ? "Request declined" : `${name} is no longer a trusted friend`;

/** Read the live status (never cached). Logged-in only; 401 otherwise. */
export const getTrustStatus = (uid: number): Promise<TrustStatus | null> =>
  rbx<unknown>(statusUrl(uid), { private: true, ttl: 0, retry429: false }).then(parseTrustStatus);

/** The only writer. Re-reads the status and sends `a` ONLY when the live status still allows it; otherwise "changed" and nothing is sent. */
export async function runAction(uid: number, a: TrustAction, me: number,
  read: () => Promise<TrustStatus | null> = () => getTrustStatus(uid),
  send: () => Promise<unknown> = () => rbx<unknown>(actionUrl(uid, a), { method: "POST", body: {}, ttl: 0, retry429: false, expectedViewer: me })): Promise<"sent" | "changed"> {
  let st: TrustStatus | null;
  try { st = await read(); } catch { return "changed"; }
  if (!actionsFor(st).includes(a)) return "changed";
  await send();
  return "sent";
}
