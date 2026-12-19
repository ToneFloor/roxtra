// Home section manager: which section is which (stable keys), and the order/hidden plan for them.
// Pure except liveSections(), which only reads the wrapper's DIRECT children (never a document-wide query, never :has()).
// Live structure (owner's logged-in Home, 2026-12-17, docs/port/specs/live-selectors.md): an inner wrapper under
// `.game-home-page-container` holds the sections as siblings: friends row, ROXTRA's panels, the event banner (hero unit),
// "Recommended For You" grids, `.game-sort-carousel-wrapper` rows (Continue, Standout Games, Favorites, ...), feedback.
//
// Keys:  "friends" | "greeting" | "roxtra" | "develop" | "event"   fixed kinds ("develop" = Games you develop, content/homePlus.ts)
//        "sort:<name>"   a sort row whose header links to /charts/v2/<Name> (language independent)
//        "text:<title>"  any other section with a header (lowercased title, as the old editor keyed Home sections)
//        a repeated key gets "#2", "#3" (Roblox shows "Recommended For You" twice)
// Sections with no header and no known kind get no key: they keep Roblox's order after the placed ones.
import type { ListCfg } from "./layout";

export type HomeSection = { key: string; label: string };
export type HomePlan = { order: string[]; hidden: string[] };

/** Keys that stay on top when the user's saved order does not mention them (turned on after the layout was saved). */
export const TOP_KEYS = ["develop", "greeting", "roxtra"];
/** ROXTRA's default arrangement (setting home.order): friends, Continue, Favorites first, the rest in Roblox's order. */
export const DEFAULT_ORDER = ["greeting", "friends", "roxtra", "develop", "sort:continue", "sort:favorites"];

const clean = (s: string | null | undefined) => (s ?? "").replace(/["\\\s]+/g, " ").trim().slice(0, 60);

const sortName = (href: string | null | undefined): string => clean(/\/charts\/v2\/([\w-]+)/i.exec(href ?? "")?.[1]);
const HEAD = '[data-testid="section-header-title-subtitle-container"]';
/** A section's header: Roblox's sort header (title in aria-label, /charts/v2/<Name> link), else its first h2/h3. */
const header = (el: Element): { href?: string | null; title?: string | null } => {
  const head = el.querySelector(HEAD);
  return head ? { href: head.getAttribute("href"), title: head.getAttribute("aria-label") || head.textContent } : { title: el.querySelector("h2,h3")?.textContent };
};

/** Key of one section (a direct child of the wrapper), or null when it cannot be named. Keys never contain quotes or backslashes (CSS-safe). */
export function sectionKey(el: Element): string | null {
  const c = el.classList;
  if (c.contains("friend-carousel-container")) return "friends";
  if (el.id === "rx-motd") return "greeting";
  if (el.id === "rx-home") return "roxtra";
  if (el.id === "rx-dev") return "develop";
  if (c.contains("sdui-feed-item-container") && el.querySelector('[data-testid="hero-unit"]')) return "event";
  const hd = header(el), name = sortName(hd.href), title = clean(hd.title);
  return name ? "sort:" + name.toLowerCase() : title ? "text:" + title.toLowerCase() : null;
}

const FIXED: Record<string, string> = { friends: "Friends", greeting: "Retro greeting", roxtra: "ROXTRA panels", develop: "Games you develop", event: "Event banner" };
/** The name the editor shows for a section (its header title; a sort row without one: its /charts/v2 name, spaced). */
export function sectionLabel(el: Element, key: string): string {
  const hd = header(el);
  return FIXED[key] ?? (clean(hd.title) || sortName(hd.href).replace(/([a-z])([A-Z])/g, "$1 $2") || key);
}

/** Repeated keys get an occurrence suffix ("#2"), so each copy can be placed on its own. */
export function numberKeys(keys: (string | null)[]): (string | null)[] {
  const seen = new Map<string, number>();
  return keys.map((k) => {
    if (!k) return null;
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return n === 1 ? k : `${k}#${n}`;
  });
}

const named = new WeakMap<Element, string>(); // a section keeps its key once found (headers only ever fill in)
/** The wrapper's direct children with their keys (null = unnamed), in DOM order. Cost: a few querySelector per not-yet-named child. */
export function liveSections(wrap: Element): { el: Element; key: string | null }[] {
  const els = [...wrap.children];
  const keys = numberKeys(els.map((el) => {
    const k = named.get(el) ?? sectionKey(el);
    if (k) named.set(el, k);
    return k;
  }));
  return els.map((el, i) => ({ el, key: keys[i] }));
}

/** For the editor: the named sections with labels ("Recommended For You (2)" for a repeated one). */
export function liveLabeled(wrap: Element): HomeSection[] {
  return liveSections(wrap).flatMap(({ el, key }) => {
    if (!key) return [];
    const n = /#(\d+)$/.exec(key);
    const label = sectionLabel(el, key.replace(/#\d+$/, ""));
    return [{ key, label: n ? `${label} (${n[1]})` : label }];
  });
}

/** The inner wrapper that holds the sections: the parent of the friends row, never the container itself. */
export function sectionWrap(friends: Element | null): HTMLElement | null {
  const w = friends?.parentElement ?? null;
  return w && !w.matches(".game-home-page-container") && w.closest(".game-home-page-container") ? w : null;
}

/** The Home part of a stored layout (roxtra.layout), read without the full normalizer (Home's bundle is byte-budgeted). */
export function homeFrom(raw: unknown): ListCfg {
  const h = (raw as { home?: { order?: unknown; hidden?: unknown } } | null)?.home;
  // only CSS-safe keys (no quote, backslash or line break: an imported layout cannot break out of the selector)
  const keys = (v: unknown) => (Array.isArray(v) ? v.filter((k): k is string => typeof k === "string" && /^[^"\\\n\r]{1,200}$/.test(k)).slice(0, 60) : []);
  const order = keys(h?.order), hidden = keys(h?.hidden);
  // Migration: the first Home editor (before 2026-12-17) keyed the wrong level and saved only "text:" keys. The current editor
  // always saves every live section, so a real layout holds a fixed or sort key ("friends" at least). Legacy lists are ignored
  // (the home.order / home.hideEvent defaults apply) and overwritten on the next save.
  if (![...order, ...hidden].some((k) => !k.startsWith("text:"))) return { order: [], hidden: [], links: [] };
  return { order, hidden, links: [] };
}

/**
 * What to apply. A saved Home layout wins; without one the two old switches decide (home.order = DEFAULT_ORDER,
 * nothing else). The Event banner follows its own switch in both cases (the editor writes that switch).
 * null = leave Roblox's Home untouched.
 */
export function homePlan(saved: ListCfg | undefined | null, order: boolean, hideEvent: boolean): HomePlan | null {
  const custom = !!saved?.order.length || !!saved?.hidden.length;
  const plan: HomePlan = {
    order: custom ? saved!.order.slice() : order ? DEFAULT_ORDER.slice() : [],
    hidden: custom ? saved!.hidden.filter((k) => k !== "event") : [],
  };
  if (hideEvent) plan.hidden.push("event");
  return plan.order.length || plan.hidden.length ? plan : null;
}

/**
 * CSS for a plan, matching ONLY tags: `wrap` is the tagged wrapper selector, sections carry data-rx-hs=<key>.
 * Placed keys get order 1..n; ROXTRA's own boxes the order does not mention stay on top; everything else
 * (unknown or new sections) shares order n+1, so it keeps Roblox's relative order below the placed ones.
 */
export function homeCss(plan: HomePlan | null, wrap: string): string {
  if (!plan) return "";
  const out: string[] = [];
  const at = (k: string) => `${wrap}>[data-rx-hs="${k}"]`; // keys are CSS-safe (sectionKey, homeFrom)
  if (plan.order.length) {
    out.push(`${wrap}{display:flex;flex-direction:column}${wrap}>*{order:${plan.order.length + 1}}`);
    TOP_KEYS.forEach((k, i) => { if (!plan.order.includes(k)) out.push(`${at(k)}{order:${i - TOP_KEYS.length}}`); });
    plan.order.forEach((k, i) => out.push(`${at(k)}{order:${i + 1}}`));
  }
  if (plan.hidden.length) out.push(plan.hidden.map(at).join(",") + "{display:none!important}");
  return out.join("\n");
}

/**
 * The editor's list: every live section in the order it is shown now (plan order, ROXTRA's unplaced boxes first,
 * then the rest in Roblox's order), with its hidden flag. Keys the page does not show now are skipped.
 */
export function homeEntries(plan: HomePlan | null, live: HomeSection[]): (HomeSection & { hidden: boolean })[] {
  const order = plan?.order ?? [], hidden = new Set(plan?.hidden ?? []);
  const rank = (k: string) => { const i = order.indexOf(k); return i >= 0 ? i + 1 : TOP_KEYS.includes(k) ? TOP_KEYS.indexOf(k) - TOP_KEYS.length : order.length + 1; };
  const seen = new Set<string>();
  return live.filter((s) => !seen.has(s.key) && seen.add(s.key))
    .map((s, i) => ({ s, i, r: rank(s.key) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map(({ s }) => ({ ...s, hidden: hidden.has(s.key) }));
}

/** Store the editor's list as the saved Home layout (the Event banner's visibility lives in its own switch). */
export const toSaved = (entries: { key: string; hidden: boolean }[]): ListCfg => ({
  order: entries.map((e) => e.key),
  hidden: entries.filter((e) => e.hidden && e.key !== "event").map((e) => e.key),
  links: [],
});
