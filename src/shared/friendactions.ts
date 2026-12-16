// Pure helpers for content/friendactions.ts: which Roblox button label means "Unfriend" and which means "your request is pending".
// Matching is on the text a button shows (any case, extra spaces ignored), because the profile markup around those buttons changes often.
// Unit tested in test/unit/friendactions.test.mjs.

/** Lower-cased, whitespace collapsed, at most 40 characters (a long text is never a button label). */
export function normalizeLabel(text: string | null | undefined): string {
  const t = (text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return t.length > 40 ? "" : t;
}

/** Roblox's own Unfriend action (profile menu). */
export const isUnfriendLabel = (label: string): boolean => /^(unfriend|remove friend|remove connection)$/.test(label);

/** The greyed button shown after you sent a friend request. */
export const isCancelLabel = (label: string): boolean => /^(pending|request sent|friend request sent|requested)$/.test(label);

/** True only when Roblox says a request YOU sent to `uid` is pending. `friends/v1/users/{me}/friends/statuses?userIds={uid}` answers
 *  `{data:[{id,status}]}`; status is one of NotFriends, Friends, RequestSent (you sent it), RequestReceived (they sent it). The enum is read
 *  from memory of Roblox's API docs and was not checked on the live site (UNVERIFIED): anything else, including a shape change, means "not pending". */
export function isRequestSent(json: unknown, uid: number): boolean {
  const rows = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(rows)) return false;
  const row = rows.find((r) => (r as { id?: unknown } | null)?.id === uid) as { status?: unknown } | undefined;
  return row?.status === "RequestSent";
}

/** The only way to withdraw a request. Right before sending anything it asks Roblox for the live status and sends the unfriend call
 *  ONLY when a request you sent is still pending. Friends (they accepted while the page still said Pending), NotFriends, RequestReceived,
 *  an error or an odd answer: nothing is sent and the result is "answered", so an existing friend is never removed by this button. */
export async function cancelIfPending(uid: number, getStatus: () => Promise<unknown>, send: () => Promise<unknown>): Promise<"sent" | "answered"> {
  let st: unknown;
  try { st = await getStatus(); } catch { return "answered"; }
  if (!isRequestSent(st, uid)) return "answered";
  await send();
  return "sent";
}
