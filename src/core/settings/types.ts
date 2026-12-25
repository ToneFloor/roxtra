// What a setting looks like in the registry. Only extension pages load the words; page scripts get ids and defaults (see defaults.ts).
export const GROUPS = ["Avatar", "Games", "Items", "Roblox Plus", "Trading", "Spending", "Friends", "Notifications", "Home", "Groups", "Profiles", "Search",
  "Appearance", "Layout", "Performance", "Cleanup", "Privacy", "Accounts", "Advanced"] as const;

export type SettingDef = {
  readonly id: string;
  readonly group: (typeof GROUPS)[number];
  readonly type: "toggle" | "select" | "color" | "range" | "textarea";
  readonly default: boolean | string | number;
  readonly label: string;
  readonly desc?: string;
  /** Extra words the search matches. */
  readonly keywords?: string;
  readonly choices?: readonly { readonly value: string; readonly label: string }[];
  readonly min?: number;
  readonly max?: number;
  readonly step?: number;
  /** Shown under this setting, and disabled while it is off. */
  readonly parent?: string;
  /** With `parent` a select: active only while the select has this value, or one of these. */
  readonly parentValue?: string | readonly string[];
  /** A second switch this one needs, outside its parent chain. */
  readonly requires?: string;
  /** Presets and imports never turn these on. An "acts-on-account" one takes a press in plain sight (settings-ui/view/row.ts), and what it offers asks again before it does something. */
  readonly risk?: "acts-on-account" | "background" | "launches";
  /** An import can never weaken these: "keep-on" stays on, "keep-low" is never raised. */
  readonly safety?: "keep-on" | "keep-low";
  readonly needs?: "login";
  /** The Roblox page it works on, e.g. "/trades". */
  readonly page?: string;
};
