// What Roblox's friend buttons say, and withdrawing a request. The markup around these buttons changes often, so the words decide. English only.
import { isObj, list, text } from "../data/read";

/** Lower case, single spaces. A long text is never a button. */
export function normalizeLabel(text: string | null | undefined): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return t.length > 40 ? "" : t;
}
export const isUnfriendLabel = (label: string): boolean => /^(unfriend|remove (friend|connection))$/.test(label);
/** Shown after you sent a request. */
export const isCancelLabel = (label: string): boolean => /^(pending|requested|(friend )?request sent)$/.test(label);
/** Roblox's own buttons in the profile header; ours goes after the last one. */
export const isHeaderLabel = (label: string): boolean => /^(message|chat|friends|connected|connections|unfriend|join|join game|join experience|pending|add friend|add connection)$/.test(label);

const statusOf = (json: unknown, user: number): string => text(list(isObj(json) ? json["data"] : null).filter(isObj).find((r) => r["id"] === user)?.["status"]);
/** Only when Roblox says a request YOU sent to `user` is waiting. Roblox answers in words (seen: NotFriends, Friends): anything else means "no". */
export const isRequestSent = (json: unknown, user: number): boolean => statusOf(json, user) === "RequestSent";
/** Withdrawing uses Roblox's "unfriend" call, so it must never run on someone who is a friend by now: the live status decides. Rejects, with nothing sent, when Roblox does not give it. */
export async function cancelIfPending(user: number, getStatus: () => Promise<unknown>, send: () => Promise<unknown>): Promise<"sent" | "answered"> {
  const status = statusOf(await getStatus(), user);
  if (!status) throw new Error("Roblox did not say how you stand with this user");
  if (status !== "RequestSent") return "answered";
  await send();
  return "sent";
}
