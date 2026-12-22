// Community page layout: order and hiding of the page's parts, as CSS only. Roblox's nodes are never moved.
// Live structure (2026-12-20): the header is a flex column, `.group-profile-header` > .group-profile-header-info (name, owner, buttons),
// .profile-insights-container (pills), .description-container, and a <div> without a class (owner cards). The cover photo lies behind it.
// The Home tab is `.group-details .tab-content` > <ng-container> (one per section, holding at most one custom element) | a custom element.
// Every section is its own custom element, so the rules use tag names: no tagging, no observer, no :has().
// They only apply while <html data-rx-cab> is set (Home tab), so Posts, Events and Store stay as they are.
export const KEY = "roxtra.communityLayout";
export type List = { readonly order: readonly string[]; readonly hidden: readonly string[] };
export type Layout = { readonly v: 1; readonly global: List; readonly per: Readonly<Record<string, List>> };
/** Communities with their own layout. A full list refuses a new one (see setOwn). */
export const MAX_PER = 50;
const MAX_KEYS = 40;
/** Only a fixed word or a custom element name (it has a hyphen) ever reaches a selector. */
export const KEY_RE = /^(?:cover|stats|about|cards|[a-z][a-z0-9]*(?:-[a-z0-9]+)+)$/;
export const HEAD_KEYS = ["cover", "stats", "about", "cards"] as const;

const keys = (v: unknown): string[] => Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === "string" && k.length <= 48 && KEY_RE.test(k)))].slice(0, MAX_KEYS) : [];
export const cleanList = (raw: unknown): List => { const r = raw as Partial<List> | null | undefined; return { order: keys(r?.order), hidden: keys(r?.hidden) }; };
export function clean(raw: unknown): Layout {
  const r = (raw && typeof raw === "object" ? raw : {}) as { global?: unknown; per?: unknown };
  const per = Object.entries(r.per && typeof r.per === "object" ? r.per : {}).filter(([id]) => /^\d{1,15}$/.test(id)).slice(0, MAX_PER);
  return { v: 1, global: cleanList(r.global), per: Object.fromEntries(per.map(([id, l]) => [id, cleanList(l)])) };
}
export const hasOwn = (c: Layout, id: string): boolean => Object.hasOwn(c.per, id);
/** The list a community uses: its own, else the one for all. */
export const listFor = (c: Layout, id: string): List => (hasOwn(c, id) ? c.per[id]! : c.global);
/** Give a community its own list, or take it away (null). Returns null when MAX_PER others have one: nothing is ever dropped to make room. */
export function setOwn(c: Layout, id: string, list: List | null): Layout | null {
  const { [id]: _, ...per } = c.per;
  if (list && Object.keys(per).length >= MAX_PER) return null;
  return { v: 1, global: c.global, per: list ? { ...per, [id]: cleanList(list) } : per };
}

const TAB = "html[data-rx-cab] .group-details .tab-content", HEAD = ".group-profile-header";
const IN_HEAD: Readonly<Record<string, string>> = { cover: ".group-cover-photo-fullwidth", stats: HEAD + ">.profile-insights-container", about: HEAD + ">.description-container", cards: HEAD + ">div:not([class])" };
const selector = (k: string) => IN_HEAD[k] ?? `${TAB}>ng-container>${k},${TAB}>${k}`;
/** "" leaves Roblox's page alone. Placed parts get order 1..n, all others n+1, which keeps Roblox's own order below them. */
export function css({ order, hidden }: List): string {
  const placed = order.filter((k) => k !== "cover"), n = placed.length + 1;
  return [
    n > 1 && `${TAB}{display:flex;flex-direction:column}${TAB}>ng-container{display:contents}${TAB}>*,${TAB}>ng-container>*,${HEAD}>*{order:${n}}${HEAD}>.group-profile-header-info{order:-1}`,
    ...placed.map((k, i) => `${selector(k)}{order:${i + 1}}`),
    hidden[0] && hidden.map(selector).join() + "{display:none!important}",
    hidden.includes("cover") && ".profile-header-with-cover{margin-top:0!important}", // the header was pulled up over the cover
  ].filter(Boolean).join("\n");
}
/** The Home tab: no hash, #!/about, or a hash that is not a tab. */
export const isHome = (hash: string): boolean => !/^#!?\/(?!about\b)/i.test(hash);

export type Part = { readonly key: string; readonly hidden: boolean };
/** The parts on this page in the order they show: placed ones first, then the rest as Roblox has them. */
export function entries<T extends { readonly key: string }>(list: List, live: readonly T[]): (T & { hidden: boolean })[] {
  const rank = (k: string) => { const i = list.order.indexOf(k); return i < 0 ? list.order.length : i; };
  return live.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s.key) - rank(b.s.key) || a.i - b.i).map(({ s }) => ({ ...s, hidden: list.hidden.includes(s.key) }));
}
/** Save the parts as they are now. Saved parts that this page does not have right now are remembered. */
export function save(list: List, parts: readonly Part[], others: readonly Part[] = []): List {
  const shown = [...parts, ...others], live = new Set(shown.map((p) => p.key)), away = (l: readonly string[]) => l.filter((k) => !live.has(k));
  return cleanList({ order: [...shown.map((p) => p.key), ...away(list.order)], hidden: [...shown.filter((p) => p.hidden).map((p) => p.key), ...away(list.hidden)] });
}

// ── drawing it ──
const STYLE = "rx-cl", CACHE = "rx.cl";
/** The community in this address. Only asked on community pages, so what is in front does not matter. */
export const groupIn = (path: string): string | null => /\/(?:communities|groups)\/(\d{1,15})(?:\/|$)/i.exec(path)?.[1] ?? null;
/** The list for one community straight from what is stored, whatever that is. */
export function pick(raw: unknown, id: string): List { const r = raw as Partial<Layout> | null | undefined, per = r?.per; return cleanList(per && Object.hasOwn(per, id) ? per[id] : r?.global); }
/** One style element, and a mark on <html> while the Home tab is open. null takes both away. */
export function paint(list: List | null): void {
  const root = document.documentElement, text = list ? css(list) : "";
  root.toggleAttribute("data-rx-cab", !!list && isHome(location.hash));
  let el = document.getElementById(STYLE);
  if (!el && text) { el = document.createElement("style"); el.id = STYLE; (document.head ?? root).append(el); }
  if (el && el.textContent !== text) el.textContent = text;
}
/** A copy the page's own storage can hand over before the first paint. Only layout keys, nothing about the account. The page can change it: read it with `pick`. */
export function keep(on: boolean, cfg: unknown): void { try { localStorage.setItem(CACHE, JSON.stringify({ on, cfg })); } catch { /* full or blocked: the next visit draws a moment later */ } }
export function kept(id: string): List | null {
  try { const c = JSON.parse(localStorage.getItem(CACHE)!); return c && c.on !== false ? pick(c.cfg, id) : null; } catch { return null; }
}
