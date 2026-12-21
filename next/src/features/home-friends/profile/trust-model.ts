// Trusted friends: what a status allows, the words, and the only way to send. Nothing goes out unless Roblox's live status still allows it.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:54975-55015, src/main-deferred/chunk-276.js:9183-9295
import { isObj } from "../data/read";

export type TrustStatus = "NotFriends" | "Friends" | "RequestSent" | "RequestReceived" | "TrustedFriends";
export type TrustAction = "add" | "accept" | "decline" | "remove";
const ALLOWS: Readonly<Record<TrustStatus, readonly TrustAction[]>> = { NotFriends: [], Friends: ["add"], RequestSent: [], RequestReceived: ["accept", "decline"], TrustedFriends: ["remove"] };
const LABEL: Readonly<Record<TrustStatus, string>> = { NotFriends: "", Friends: "Add trusted friend", RequestSent: "Trusted request sent", RequestReceived: "Wants to be trusted friends", TrustedFriends: "Trusted friend" };
const PATH: Readonly<Record<TrustAction, string>> = { add: "send-trusted-friend-request", accept: "accept-trusted-friend-request", decline: "decline-trusted-friend-request", remove: "remove-trusted-friend" };

/** Anything but one of the five known words is null: then nothing is shown. */
export function parseTrustStatus(json: unknown): TrustStatus | null {
  const s = isObj(json) ? json["status"] : null;
  return typeof s === "string" && Object.hasOwn(ALLOWS, s) ? s as TrustStatus : null;
}
export const actionsFor = (st: TrustStatus | null): TrustAction[] => (st ? [...ALLOWS[st]] : []);
export const statusLabel = (st: TrustStatus | null): string => (st ? LABEL[st] : "");
export const actionUrl = (user: number, a: TrustAction): string => `https://friends.roblox.com/v1/users/${user}/${PATH[a]}`;
export const statusUrl = (user: number): string => `https://friends.roblox.com/v1/my/trusted-friends/${user}/status`;
export const afterAction = (a: TrustAction): TrustStatus => (a === "add" ? "RequestSent" : a === "accept" ? "TrustedFriends" : "Friends");

export function confirmText(a: TrustAction, name: string): { title: string; body: string; confirm: string; danger: boolean } {
  switch (a) {
    case "add": return { title: `Send ${name} a trusted friend request?`, body: "They have to accept it before you become trusted friends.", confirm: "Send request", danger: false };
    case "accept": return { title: `Accept ${name} as a trusted friend?`, body: "You become trusted friends right away.", confirm: "Accept", danger: false };
    case "decline": return { title: `Decline ${name}'s trusted friend request?`, body: "You stay friends. They can send a new request later.", confirm: "Decline", danger: true };
    case "remove": return { title: `Remove ${name} as a trusted friend?`, body: `${name} will stay your friend, but no longer as a trusted friend. Making them trusted again takes a new request that they have to accept.`, confirm: "Remove", danger: true };
  }
}
export const doneText = (a: TrustAction, name: string): string => ({ add: `Trusted friend request sent to ${name}`, accept: `${name} is now a trusted friend`, decline: "Request declined", remove: `${name} is no longer a trusted friend` })[a];

/** "changed": the live status no longer allows it, or could not be read. Then nothing was sent. */
export async function runAction(_user: number, a: TrustAction, _me: number, read: () => Promise<TrustStatus | null>, send: () => Promise<unknown>): Promise<"sent" | "changed"> {
  const st = await read().catch(() => null);
  if (!actionsFor(st).includes(a)) return "changed";
  await send();
  return "sent";
}
