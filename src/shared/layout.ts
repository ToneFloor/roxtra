// Declarative page-layout model (pure: no DOM, no chrome.*). The content script turns it into CSS
// `order` / `display:none` rules on Roblox's own elements; nothing here ever touches the page.
//
// Every region (sidebar, top bar, home sections) is a list of items identified by a stable key:
//   - Roblox links:   normalised href path, digits collapsed ("/users/*/profile", "/charts")
//   - other items:    "text:<label>" or "#<id>" (decided by the content script)
//   - our own links:  "custom:<n>"

export type CustomLink = { key: string; label: string; url: string };
export type ListCfg = { order: string[]; hidden: string[]; links: CustomLink[] };
export type Region = "sidebar" | "topbar" | "home";
export type LayoutCfg = { v: 1; sidebar: ListCfg; topbar: ListCfg; home: ListCfg };
export type LiveItem = { key: string; label: string };
export type Entry = { key: string; label: string; hidden: boolean; url?: string };

export const LAYOUT_KEY = "roxtra.layout";
/** Event the gear-menu "Layout" item sends: the layout part opens (or closes) the editor. */
export const LAYOUT_EVENT = "roxtra:toggle-layout";
export const REGIONS: Region[] = ["sidebar", "topbar", "home"];
const MAX_ITEMS = 60;
const MAX_LINKS = 12;
const MAX_LABEL = 40;
const MAX_KEY = 200;

export const emptyList = (): ListCfg => ({ order: [], hidden: [], links: [] });
export const emptyLayout = (): LayoutCfg => ({ v: 1, sidebar: emptyList(), topbar: emptyList(), home: emptyList() });

/** Only https roblox.com (or a subdomain) or a same-site relative path. Returns the cleaned URL or null. */
export function safeUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s.length > 500 || /[\u0000-\u001f\u007f\s\\]/.test(s)) return null;
  if (s.startsWith("/")) {
    if (s.startsWith("//")) return null; // protocol-relative = another host
    return s;
  }
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (host !== "roblox.com" && !host.endsWith(".roblox.com")) return null;
  return u.href;
}

/** Stable key for a link href: same-site path (lowercased, numbers collapsed), host kept for other subdomains. */
export function keyFromHref(href: string): string | null {
  let u: URL;
  try { u = new URL(href, "https://www.roblox.com/"); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const path = (u.pathname.toLowerCase().replace(/\d+/g, "*").replace(/\/+$/, "")) || "/";
  const host = u.hostname.toLowerCase();
  return host === "www.roblox.com" || host === "roblox.com" ? path : host + path;
}

const str = (v: unknown, max: number): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

function uniqKeys(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const k of v) {
    const s = str(k, MAX_KEY);
    if (s && !out.includes(s)) out.push(s);
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

function normList(raw: unknown, allowLinks: boolean): ListCfg {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const links: CustomLink[] = [];
  if (allowLinks && Array.isArray(r.links)) {
    for (const l of r.links as Record<string, unknown>[]) {
      if (!l || typeof l !== "object") continue;
      const label = str(l.label, MAX_LABEL), url = safeUrl(l.url), key = str(l.key, MAX_KEY);
      if (!label || !url || !key || !key.startsWith("custom:") || links.some((x) => x.key === key)) continue;
      links.push({ key, label, url });
      if (links.length >= MAX_LINKS) break;
    }
  }
  const linkKeys = new Set(links.map((l) => l.key));
  // A custom key in order/hidden that no longer has a link is junk.
  const keep = (k: string) => !k.startsWith("custom:") || linkKeys.has(k);
  return { order: uniqKeys(r.order).filter(keep), hidden: uniqKeys(r.hidden).filter(keep), links };
}

/** Accept anything (storage, import), return a valid config. Unknown fields are dropped. */
export function normalizeLayout(raw: unknown): LayoutCfg {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { v: 1, sidebar: normList(r.sidebar, true), topbar: normList(r.topbar, true), home: normList(r.home, false) };
}

export const isDefaultList = (l: ListCfg): boolean => !l.order.length && !l.hidden.length && !l.links.length;

/**
 * Merge stored order with what the page shows now. Saved order first (only keys that still exist),
 * then live items the config has never seen (new Roblox items land at the end, in Roblox's order),
 * then custom links not yet placed. Keys for items Roblox removed are dropped.
 */
export function mergeLive(list: ListCfg, live: LiveItem[]): Entry[] {
  const liveMap = new Map<string, LiveItem>();
  for (const it of live) if (!liveMap.has(it.key)) liveMap.set(it.key, it);
  const linkMap = new Map(list.links.map((l) => [l.key, l]));
  const hidden = new Set(list.hidden);
  const out: Entry[] = [];
  const seen = new Set<string>();
  const push = (key: string) => {
    if (seen.has(key)) return;
    const lv = liveMap.get(key), ln = linkMap.get(key);
    if (!lv && !ln) return;
    seen.add(key);
    out.push(ln ? { key, label: ln.label, url: ln.url, hidden: hidden.has(key) } : { key, label: lv!.label, hidden: hidden.has(key) });
  };
  for (const k of list.order) push(k);
  for (const it of live) push(it.key);
  for (const l of list.links) push(l.key);
  return out;
}

/** Turn the merged view back into a stored list (this is where removed items are forgotten). */
export function fromEntries(entries: Entry[], links: CustomLink[]): ListCfg {
  const keys = entries.map((e) => e.key);
  return {
    order: keys,
    hidden: entries.filter((e) => e.hidden).map((e) => e.key),
    links: links.filter((l) => keys.includes(l.key)),
  };
}

/** Move `key` by `delta` places within `order` (clamped). Returns a new array. */
export function moveItem(order: string[], key: string, delta: number): string[] {
  const i = order.indexOf(key);
  if (i < 0 || !delta) return order.slice();
  const j = Math.max(0, Math.min(order.length - 1, i + delta));
  const out = order.slice();
  out.splice(i, 1);
  out.splice(j, 0, key);
  return out;
}

export function toggleHidden(list: ListCfg, key: string, hide?: boolean): ListCfg {
  const isHidden = list.hidden.includes(key);
  const want = hide ?? !isHidden;
  if (want === isHidden) return { ...list, hidden: list.hidden.slice() };
  return { ...list, hidden: want ? [...list.hidden, key] : list.hidden.filter((k) => k !== key) };
}

export function addLink(list: ListCfg, label: string, url: string): { list: ListCfg; error?: string } {
  const l = str(label, MAX_LABEL);
  if (!l) return { list, error: "Give the link a name." };
  const u = safeUrl(url);
  if (!u) return { list, error: "Only https://…roblox.com links or paths starting with / are allowed." };
  if (list.links.length >= MAX_LINKS) return { list, error: `At most ${MAX_LINKS} custom links.` };
  let n = 1;
  while (list.links.some((x) => x.key === `custom:${n}`)) n++;
  const key = `custom:${n}`;
  return { list: { order: [...list.order, key], hidden: list.hidden.slice(), links: [...list.links, { key, label: l, url: u }] } };
}

export function removeLink(list: ListCfg, key: string): ListCfg {
  return {
    order: list.order.filter((k) => k !== key),
    hidden: list.hidden.filter((k) => k !== key),
    links: list.links.filter((l) => l.key !== key),
  };
}

export const exportLayout = (cfg: LayoutCfg): string => JSON.stringify(normalizeLayout(cfg), null, 2);

export function importLayout(text: string): { cfg?: LayoutCfg; error?: string } {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { error: "That isn't valid JSON." }; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "Expected a layout object." };
  if ((raw as { v?: unknown }).v !== 1) return { error: "Unknown layout version." };
  return { cfg: normalizeLayout(raw) };
}

/**
 * CSS for one region. `items` maps each entry to a selector for the element to order/hide;
 * entries without a selector are skipped. Empty string when the list is default (Roblox untouched).
 */
export function regionCss(container: string, items: { sel: string | null; hidden: boolean }[], flexColumn: boolean): string {
  const rules: string[] = [];
  items.forEach((it, i) => {
    if (!it.sel) return;
    rules.push(`${it.sel}{order:${i + 1}${it.hidden ? ";display:none!important" : ""}}`);
  });
  if (!rules.length) return "";
  if (flexColumn) rules.unshift(`${container}{display:flex!important;flex-direction:column}`);
  return rules.join("\n");
}

export type KeyedLink = { key: string; base: string; nth: number; hrefs: string[] };

/**
 * Keys for a list of link hrefs (null = item without a link). Roblox repeats links (profile row +
 * profile entry, Plus entry + Plus upsell) in mixed absolute/relative form, so each key gets an
 * occurrence suffix: "/plus", "/plus#2". `hrefs` = every raw href form seen for that base key,
 * so the CSS matches both "/plus" and "https://www.roblox.com/plus".
 */
export function keyLinks(hrefs: (string | null)[]): (KeyedLink | null)[] {
  const forms = new Map<string, string[]>();
  const bases = hrefs.map((h) => (h ? keyFromHref(h) : null));
  bases.forEach((b, i) => {
    if (!b) return;
    const f = forms.get(b) ?? [];
    if (!f.includes(hrefs[i]!)) f.push(hrefs[i]!);
    forms.set(b, f);
  });
  const seen = new Map<string, number>();
  return bases.map((b) => {
    if (!b) return null;
    const nth = (seen.get(b) ?? 0) + 1;
    seen.set(b, nth);
    return { key: nth === 1 ? b : `${b}#${nth}`, base: b, nth, hrefs: forms.get(b)! };
  });
}

/** CSS selector for the nth <li> of `list` whose direct link matches any of `hrefs` (pure CSS, no DOM tagging). */
export const linkItemSel = (list: string, k: KeyedLink): string =>
  `${list} > li:nth-child(${k.nth} of :has(> a:is(${k.hrefs.map((h) => `[href=${cssStr(h)}]`).join(",")})))`;

/** Escape a string for a CSS attribute value in double quotes. */
export const cssStr = (s: string): string => `"${s.replace(/["\\\n\r]/g, (c) => "\\" + c.charCodeAt(0).toString(16) + " ")}"`;
