// The settings of this area. You own the words (label, desc, keywords). Ids, types, defaults, choices, ranges, risk and safety may not change:
// next/test/core/settings-registry.test.mjs compares them with 0.8.0.
import type { SettingDef } from "../../core/settings/types";

export default [
  { id: "creator.gearItem", group: "Spending", type: "toggle", default: true, parent: "creator.enabled",
    label: "\"Creator dashboard\" in the gear menu",
    desc: "Adds a shortcut to the gear menu at the top of every Roblox page.",
    keywords: "gear menu shortcut top bar creator" },
  { id: "accounts.enabled", group: "Accounts", type: "toggle", default: true, risk: "acts-on-account",
    label: "Account switcher (this computer only)",
    desc: "Opens ROXTRA from Roblox's Switch Accounts menu. Set a passphrase before saving logins. They are encrypted in this browser. Anyone with access to your unlocked browser can use them. Never share an export.",
    keywords: "switch account sign in login alt sibling cookie session" },
  { id: "settings.inRoblox", group: "Advanced", type: "toggle", default: true, page: "/my/account",
    label: "Roxtra settings inside Roblox",
    desc: "Adds a Roblox and Roxtra switch to Settings. Search both from one field. Account actions and custom CSS stay on the full Roxtra settings page.",
    keywords: "roblox settings page tab account native inside" },
  { id: "settings.gearItem", group: "Advanced", type: "toggle", default: true, parent: "settings.inRoblox",
    label: "\"ROXTRA settings\" in the gear menu",
    desc: "Adds a shortcut to Roxtra settings under \"Settings\" in the gear menu on every Roblox page.",
    keywords: "gear menu shortcut top bar" },
] as const satisfies readonly SettingDef[];
