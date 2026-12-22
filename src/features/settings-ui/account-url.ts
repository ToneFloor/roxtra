// The address of the ROXTRA tab on Roblox's settings page. Pure.

/** Does this `?search` ask for the ROXTRA tab? */
export const wantsTab = (search: string): boolean => new URLSearchParams(search).get("roxtra") === "settings";
/** The same `?search` without our part, "" when nothing else is left. */
export function withoutTab(search: string): string {
  const p = new URLSearchParams(search);
  p.delete("roxtra");
  return p.size ? `?${p}` : "";
}
/** `#!/roxtra`, also with a query or a slash behind it: the old way in, still in people's bookmarks. */
export const isTabHash = (hash: string): boolean => /^#!?\/roxtra(?:[/?].*)?$/i.test(hash);
