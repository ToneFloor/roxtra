// Pure helpers for the ROXTRA tab on /my/account and the gear-menu item (no DOM, no chrome.*; unit-tested in
// test/unit/accounttab.test.mjs).

export const TAB_ID = "roxtra";
export const TAB_HASH = "#!/roxtra";
/** Roblox's settings router rewrites any hash it does not know to its first tab, so the deep link is a query parameter
 *  (its router ignores it); the content script reads it, opens the tab and removes it again. */
export const TAB_QUERY = "roxtra=settings";
export const TAB_URL = "https://www.roblox.com/my/account?" + TAB_QUERY;
/** The gear item on /my/account opens the tab in place through this function, which accountsettings.ts puts on the content
 *  scripts' own global (the extension's isolated world: the page cannot see or call it). It replaced the DOM event
 *  "roxtra:open-settings", which any page script could fire. Returns true when the tab opened (the click is then handled). */
export const OPEN_HOOK = "__roxtraOpenSettings";
type Hooks = Record<string, ((e: Event) => boolean) | undefined>;
export const setOpenHook = (fn: ((e: Event) => boolean) | undefined) => { (globalThis as unknown as Hooks)[OPEN_HOOK] = fn; };
/** Called by the gear item with its click: opens in place only for a real user click (isTrusted). */
export const openInPlace = (e: Event): boolean => e.isTrusted && ((globalThis as unknown as Hooks)[OPEN_HOOK]?.(e) ?? false);

/** True when a `?search` string asks for the ROXTRA tab. */
export function wantsRoxtraTab(search: string): boolean {
  return new URLSearchParams(search).get("roxtra") === "settings";
}

/** The `?search` string without the ROXTRA parameter ("" when nothing else is left). */
export function withoutRoxtraParam(search: string): string {
  const p = new URLSearchParams(search); p.delete("roxtra");
  const q = p.toString();
  return q ? "?" + q : "";
}

/** True for `#!/roxtra` and its forms with a query or trailing slash (`#!/roxtra/`, `#!/roxtra?x=1`). */
export function isRoxtraHash(hash: string): boolean {
  return /^#!?\/roxtra(?:[/?].*)?$/i.test(hash);
}

/** The tab name of a Roblox settings hash (`#!/privacy` -> "privacy"), or "" when it is not a tab route. */
export function tabOfHash(hash: string): string {
  return /^#!\/([a-z0-9-]+)/i.exec(hash)?.[1]?.toLowerCase() ?? "";
}

/** Menu arrow-key navigation over `len` items, wrapping. `cur` is -1 when focus is not on an item. Null = not our key. */
export function nextMenuIndex(len: number, cur: number, key: string): number | null {
  if (len <= 0) return null;
  if (key === "Home") return 0;
  if (key === "End") return len - 1;
  if (key === "ArrowDown") return cur < 0 ? 0 : (cur + 1) % len;
  if (key === "ArrowUp") return cur < 0 ? len - 1 : (cur - 1 + len) % len;
  return null;
}
