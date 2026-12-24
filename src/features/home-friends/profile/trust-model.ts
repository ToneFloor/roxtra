// The rules of trusted friends, without page or network: what a status allows, Roblox's addresses, the words, and the one guarded way to send.
export type TrustStatus = "NotFriends" | "Friends" | "RequestSent" | "RequestReceived" | "TrustedFriends";
export type TrustAction = "add" | "accept" | "decline" | "remove";

const STATES: Readonly<Record<TrustStatus, string>> = {
  NotFriends: "", Friends: "Not a trusted friend", RequestSent: "Trusted friend request sent", RequestReceived: "Wants to be your trusted friend", TrustedFriends: "Trusted friend",
};
/** In the order the buttons stand. `from`: the only status that allows it. `to`: the status afterwards. `news`: what to say about it then. */
const ACTIONS: Readonly<Record<TrustAction, { from: TrustStatus; to: TrustStatus; path: string; news(who: string): string }>> = {
  add: { from: "Friends", to: "RequestSent", path: "send-trusted-friend-request", news: (who) => `You asked ${who}. Once they accept, you are trusted friends.` },
  accept: { from: "RequestReceived", to: "TrustedFriends", path: "accept-trusted-friend-request", news: (who) => `You and ${who} trust each other from now on.` },
  decline: { from: "RequestReceived", to: "Friends", path: "decline-trusted-friend-request", news: (who) => `Declined. You and ${who} stay friends.` },
  remove: { from: "TrustedFriends", to: "Friends", path: "remove-trusted-friend", news: (who) => `${who} is back to being a normal friend.` },
};

/** Null: none of the five words we know. */
export function parseTrustStatus(json: unknown): TrustStatus | null {
  const said = typeof json === "object" && json && !Array.isArray(json) ? (json as { status?: unknown }).status : null;
  return (Object.keys(STATES) as TrustStatus[]).find((s) => s === said) ?? null;
}
export const actionsFor = (st: TrustStatus | null): TrustAction[] => (Object.keys(ACTIONS) as TrustAction[]).filter((a) => ACTIONS[a].from === st);
export const statusLabel = (st: TrustStatus | null): string => st ? STATES[st] : "";
export const afterAction = (a: TrustAction): TrustStatus => ACTIONS[a].to;

export const statusUrl = (user: number): string => `https://friends.roblox.com/v1/my/trusted-friends/${user}/status`;
export const actionUrl = (user: number, a: TrustAction): string => `https://friends.roblox.com/v1/users/${user}/${ACTIONS[a].path}`;

export const confirmText = (a: TrustAction, name: string): { title: string; body: string; confirm: string; danger: boolean } => ({
  add: { title: `Ask ${name} to be your trusted friend?`, body: "They get a request and have to accept it first.", confirm: "Add trusted friend", danger: false },
  accept: { title: `Become trusted friends with ${name}?`, body: "They asked you, so it counts as soon as you accept.", confirm: "Accept", danger: false },
  decline: { title: `Decline the trusted friend request from ${name}?`, body: "You stay friends, and they can ask you again.", confirm: "Decline", danger: true },
  remove: { title: `Remove ${name} from your trusted friends?`, body: "They stay your normal friend. To make them a trusted friend again, you have to send a new request that they must accept.", confirm: "Remove", danger: true },
})[a];
/** The good message after an action. Without `who` (streamer mode) only that it is done. */
export const newsOf = (a: TrustAction, who: string): string => who ? ACTIONS[a].news(who) : "Done.";

/** Sends once, and only while the live status allows it. No answer about the status is an error, not "changed". */
export async function runAction(a: TrustAction, read: () => Promise<TrustStatus | null>, send: () => Promise<unknown>): Promise<"sent" | "changed"> {
  if (await read() !== ACTIONS[a].from) return "changed";
  await send();
  return "sent";
}
