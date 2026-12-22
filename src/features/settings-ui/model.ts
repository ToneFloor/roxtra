// What the settings page knows about settings: topics, order, nesting, what is active. Pure: no page, no chrome.
import { robux } from "../../core/format";
import type { SettingDef } from "../../core/settings/types";

export type Value = boolean | string | number;
export type Values = Readonly<Record<string, Value>>;
/** One setting as the page shows it (f/settings.json, made by words.ts). */
export type Opt = Pick<SettingDef, "id" | "group" | "type" | "default" | "choices" | "min" | "max" | "step" | "parent" | "parentValue" | "requires" | "risk" | "safety" | "needs" | "page"> & {
  readonly title: string;
  readonly short: string;
  readonly does?: string;
};
/** What a row needs only after "Details" or a search (f/settings-more.json). */
export type More = { readonly more: string; /** Every word the search looks at, each once. */ readonly words: string };

export type TopicIcon = "avatar" | "games" | "people" | "items" | "look" | "privacy" | "tools";
/** The first group gives the topic its address (#g-Avatar), and other pages link there: keep the order. */
export const TOPICS: readonly { title: string; hint: string; icon: TopicIcon; groups: readonly string[] }[] = [
  { title: "Avatar & outfits", hint: "Previews and the 3D editor", icon: "avatar", groups: ["Avatar"] },
  { title: "Games & servers", hint: "Joining, badges and playtime", icon: "games", groups: ["Games"] },
  { title: "Friends & communities", hint: "Profiles and notifications", icon: "people", groups: ["Friends", "Groups", "Profiles", "Notifications"] },
  { title: "Items & trading", hint: "Prices, trades and spending", icon: "items", groups: ["Items", "Trading", "Spending", "Roblox Plus"] },
  { title: "Home & appearance", hint: "Layout, themes and ads", icon: "look", groups: ["Home", "Appearance", "Layout", "Cleanup"] },
  { title: "Accounts & privacy", hint: "Switching and streamer mode", icon: "privacy", groups: ["Accounts", "Privacy"] },
  { title: "Search & tools", hint: "Power Search and speed", icon: "tools", groups: ["Search", "Performance", "Advanced"] },
];
export const QUICK: readonly string[] = ["peek.enabled", "servers.enabled", "search.enabled", "theme.amoled", "item.insights", "trades.insights"];

/** A group's name on the page. The registry keeps the old one: addresses and stored places use it. */
export const groupName = (g: string): string => g === "Groups" ? "Communities" : g;
/** Two groups are too long for one tab. */
const SPLIT: Readonly<Record<string, readonly string[]>> = {
  Avatar: ["Profiles & previews", "Avatar editor", "Outfit tools"],
  Games: ["Joining", "Public servers", "Private servers", "Details & playtime", "Badges", "Discover", "Store"],
};
export function tabOf({ group, id }: { group: string; id: string }): string {
  if (group === "Avatar") {
    if (/^(peek|profile|outfits|banned)\./.test(id)) return "Profiles & previews";
    return /^aved\.|^avatar\.(wrap|gridMulti|advanced|aved|ugcTester)$/.test(id) ? "Avatar editor" : "Outfit tools";
  }
  if (group === "Games") {
    if (/^servers\.(quick|joinMode|randomButton)$/.test(id)) return "Joining";
    if (/^servers\.(ps|private)|^games\.psConfirm$/.test(id)) return "Private servers";
    if (id.startsWith("servers.")) return "Public servers";
    if (id.startsWith("discover.")) return "Discover";
    if (id.startsWith("store.")) return "Store";
    return /badge/i.test(id) ? "Badges" : "Details & playtime";
  }
  return groupName(group);
}
export type Tab = { readonly key: string; readonly name: string; readonly topic: number };
/** Every tab that has a setting here, in order. */
export function tabsOf(opts: readonly { group: string; id: string }[]): Tab[] {
  const here = new Set(opts.map(tabOf));
  return TOPICS.flatMap(({ groups }, topic) => groups.flatMap((g) => (SPLIT[g] ?? [groupName(g)]).map((name, i) => ({ key: `g-${g.replaceAll(" ", "-")}${i ? `-${i}` : ""}`, name, topic })))).filter((t) => here.has(t.name));
}

/** Not offered inside Roblox's own page, and refused by the worker from there: what acts on the account, and custom CSS. */
export const fullPageOnly = (o: { id: string; risk?: string }): boolean => o.id === "adv.customCss" || o.risk === "acts-on-account";

/** Children right under their parent, with how deep they sit. */
export function order<T extends { id: string; parent?: string }>(opts: readonly T[]): { opt: T; depth: number }[] {
  const ids = new Set(opts.map((o) => o.id)), out: { opt: T; depth: number }[] = [], seen = new Set<string>();
  const walk = (o: T, depth: number) => {
    if (seen.has(o.id)) return;
    seen.add(o.id); out.push({ opt: o, depth });
    for (const k of opts) if (k.parent === o.id) walk(k, depth + 1);
  };
  for (const o of opts) if (!o.parent || !ids.has(o.parent)) walk(o, 0);
  for (const o of opts) walk(o, 0); // a circle of parents would hide its members: still show them
  return out;
}

type Need = Pick<SettingDef, "id" | "default" | "parent" | "parentValue" | "requires">;
export const valueOf = (o: Need, cur: Values): Value => cur[o.id] ?? o.default;
/** The setting that keeps this one off: the outermost parent that is in the way. */
export function blocker<T extends Need>(o: T, cur: Values, map: ReadonlyMap<string, T>): T | undefined {
  const also = o.requires ? map.get(o.requires) : undefined;
  let out = also && !valueOf(also, cur) ? also : undefined, x: T | undefined = o;
  for (let n = 0; x?.parent && n < 8; n++) {
    const p = map.get(x.parent);
    if (p) {
      const v = valueOf(p, cur), want = x.parentValue;
      if (want == null ? v !== true : !([] as string[]).concat(want as string).includes(String(v))) out = p;
    }
    x = p;
  }
  return out;
}
export const isActive = <T extends Need>(o: T, cur: Values, map: ReadonlyMap<string, T>): boolean => !blocker(o, cur, map);
export const isChanged = (o: Need, cur: Values): boolean => cur[o.id] !== undefined && cur[o.id] !== o.default;

/** A slider's number in words. */
export function rangeText(id: string, v: number): string {
  switch (id) {
    case "peek.delay": return `${(v / 1000).toFixed(2)} s`;
    case "trades.fairBand": case "layout.width": return `${v}%`;
    case "profile.copyOutfitCap": return robux(v);
    case "avatar.accessoryCap": return `${v} item${v === 1 ? "" : "s"}`;
    case "notify.quietFrom": case "notify.quietTo": return `${String(v).padStart(2, "0")}:00`;
    default: return String(v);
  }
}
