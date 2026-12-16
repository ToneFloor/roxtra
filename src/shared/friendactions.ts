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
