// Power Search settings, read by the always-on stub (content/powersearch.ts) and handed to the lazy UI module.
import type { Settings } from "./settingsCore";
import { parseCombo, type Combo } from "./combo";

export type Cfg = { nav: boolean; banned: boolean; on: boolean; shortcut: string; combo: Combo | null; button: boolean; sources: Record<"users" | "games" | "items" | "groups" | "mygames" | "docs" | "devforum", boolean>; local: boolean; history: boolean; creator: boolean };
export const shortcutLabel = (key: string) => ({ "ctrl+k": "Ctrl+K", "alt+k": "Alt+K", "ctrl+/": "Ctrl+/" } as Record<string, string>)[key];

export const cfgOf = (s: Settings): Cfg => ({
  nav: s["search.navSuggest"] !== false, banned: s["search.bannedUsers"] !== false,
  on: s["search.enabled"] !== false, shortcut: String(s["search.shortcut"] ?? "ctrl+k"), combo: parseCombo(String(s["search.shortcut"] ?? "ctrl+k")), button: s["search.button"] !== false,
  sources: { users: s["search.users"] !== false, games: s["search.games"] !== false, items: s["search.items"] !== false, groups: s["search.groups"] !== false, mygames: s["search.mygames"] !== false, docs: s["search.docs"] !== false, devforum: s["search.devforum"] !== false },
  local: s["search.local"] !== false, history: s["search.history"] !== false, creator: s["creator.enabled"] !== false,
});
