// Home's sections: the names they have in a saved layout, and what to apply. Keys, stored by 0.8.0 too:
//   friends, greeting, roxtra, develop, hero, event   fixed kinds
//   sort:<name>      a game row, by its /charts/v2/<Name> link, so the language does not matter
//   text:<title>     any other section with a title.       "#2" marks a repeated one.
import { numberKeys, orderCss, type Plan } from "../layout/order";

/** Our own boxes: on top until the user places them. */
export const TOP_KEYS = ["hero", "develop", "greeting", "roxtra"] as const;
/** home.order: the friends row, Continue and Favorites first. */
export const DEFAULT_ORDER = ["greeting", "friends", "roxtra", "develop", "sort:continue", "sort:favorites"] as const;
const OURS: Readonly<Record<string, string>> = { "rx-motd": "greeting", "rx-home": "roxtra", "rx-dev": "develop", "rx-hero": "hero" };

const clean = (s: string | null | undefined) => (s ?? "").replace(/["\\\s]+/g, " ").trim().slice(0, 60);
const sortName = (href: string | null | undefined) => clean(/\/charts\/v2\/([\w-]+)/i.exec(href ?? "")?.[1]);

function header(el: Element): { name: string; title: string } {
  const head = el.querySelector('[data-testid="section-header-title-subtitle-container"]');
  return head ? { name: sortName(head.getAttribute("href")), title: clean(head.getAttribute("aria-label") || head.textContent) } : { name: "", title: clean(el.querySelector("h2,h3")?.textContent) };
}

/** null: a section nobody can name. It keeps Roblox's place, after the placed ones. */
export function sectionKey(el: Element): string | null {
  const c = el.classList;
  if (c.contains("friend-carousel-container")) return "friends";
  if (OURS[el.id]) return OURS[el.id]!;
  if (c.contains("sdui-feed-item-container") && el.querySelector('[data-testid="hero-unit"]')) return "event";
  const { name, title } = header(el);
  return name ? `sort:${name.toLowerCase()}` : title ? `text:${title.toLowerCase()}` : null;
}

const NAMES: Readonly<Record<string, string>> = { friends: "Friends", greeting: "Retro greeting", roxtra: "ROXTRA panels", develop: "Games you develop", hero: "Big banner", event: "Event banner" };
export function sectionLabel(el: Element, key: string): string {
  if (NAMES[key]) return NAMES[key]!;
  const { name, title } = header(el);
  return title || name.replace(/([a-z])([A-Z])/g, "$1 $2") || key;
}
/** A readable name for a saved key whose section is not on the page. */
export function keyLabel(key: string): string {
  const [, base = key, n] = /^(.*?)(?:#(\d+))?$/.exec(key) ?? [], words = NAMES[base] ?? base.replace(/^(sort|text):/, "").replace(/(^|\s)\S/g, (c) => c.toUpperCase());
  return n ? `${words} (${n})` : words;
}

const known = new WeakMap<Element, string>(); // headers fill in late, but a key once found stays
/** `wrap`'s own children with their keys. Reads a few elements per child that has no key yet, never the whole page. */
export function liveSections(wrap: Element): { el: Element; key: string | null }[] {
  const els = [...wrap.children];
  const keys = numberKeys(els.map((el) => { const k = known.get(el) ?? sectionKey(el); if (k) known.set(el, k); return k; }));
  return els.map((el, i) => ({ el, key: keys[i] ?? null }));
}
/** Write the keys on the sections, so `homeCss` finds them. Call it in the same frame Roblox added them. */
export function tagSections(wrap: Element): void {
  for (const { el, key } of liveSections(wrap)) if (el.getAttribute("data-rx-hs") !== key) { if (key) el.setAttribute("data-rx-hs", key); else el.removeAttribute("data-rx-hs"); }
}
/** The box that holds the sections: around the friends row, never the page container itself. */
export function sectionWrap(friends: Element | null): HTMLElement | null {
  const w = friends?.parentElement ?? null;
  return w && !w.matches(".game-home-page-container") && w.closest(".game-home-page-container") ? w : null;
}

/** The Home part of what is stored. Keys that could break out of a selector are dropped. */
export function homeFrom(raw: unknown): { order: string[]; hidden: string[]; links: never[] } {
  const home = (raw as { home?: { order?: unknown; hidden?: unknown } } | null | undefined)?.home;
  const keys = (v: unknown) => (Array.isArray(v) ? v.filter((k): k is string => typeof k === "string" && /^[^"\\\n\r]{1,200}$/.test(k)).slice(0, 200) : []);
  const order = keys(home?.order), hidden = keys(home?.hidden);
  // The first editor (before 2026-12-17) named the wrong boxes and saved only "text:" keys: not a layout anyone made
  return [...order, ...hidden].some((k) => !k.startsWith("text:")) ? { order, hidden, links: [] } : { order: [], hidden: [], links: [] };
}

/** What to do on Home: the user's own layout, else the two switches. The event banner always follows its own switch. null = nothing. */
export function homePlan(saved: Plan | null | undefined, order: boolean, hideEvent: boolean): Plan | null {
  const own = !!(saved?.order.length || saved?.hidden.length);
  const plan = { order: own ? [...saved!.order] : order ? [...DEFAULT_ORDER] : [], hidden: own ? saved!.hidden.filter((k) => k !== "event") : [] };
  if (hideEvent) plan.hidden.push("event");
  return plan.order.length || plan.hidden.length ? plan : null;
}
export const homeCss = (plan: Plan | null, wrap: string): string => orderCss(plan, wrap, { tag: "data-rx-hs", column: true, top: TOP_KEYS });
