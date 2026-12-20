// Community page layout (setting groups.layout): order and hiding of a community page's parts, as pure CSS.
// Live structure (owner's logged-in Brave, 2026-12-20, Redwing Works / Paradoxum Games / a personal community):
//   cover:  .group-cover-photo-fullwidth (inside group-react-cover-photo); the header below it is pulled up over it by
//           .profile-header-with-cover{margin-top:-128px}
//   header: .group-profile-header (flex column) > .group-profile-header-info (name, owner, actions) | .profile-insights-container
//           (the pills) | .description-container | an unclassed <div> holding owner cards ("Complete your community")
//   Home tab: .group-details .tab-content (display:block) > <ng-container> (one per profilePlatform.componentOrdering entry) each
//           holding at most ONE custom element: group-announcements, group-events, group-experience-servers, group-games,
//           group-forums-discovery, (group-videos); then group-payouts and community-tiers-disclosure-banner as direct children.
// Because every Home section is its own custom element, the CSS keys on TAG NAMES: no tagging, no observer, no :has().
// The ng-containers become display:contents so the custom elements are the flex items. The Home-tab rules apply only while
// <html data-rx-cab> is set (community page, Home tab; set by content/communityEarly.ts), so Posts / Events / Store are untouched.
// Keys: "cover" (hide only) | "stats" | "about" | "cards" (top of the page) | a custom element name (Home tab).

export const CL_KEY = "roxtra.communityLayout";
export type CList = { order: string[]; hidden: string[] };
export type CLayout = { v: 1; global: CList; per: Record<string, CList> };
/** Communities with their own layout (oldest dropped first). */
export const MAX_PER = 50;
const MAX_KEYS = 40;
/** Only these shapes ever reach a selector: a fixed word, or a lowercase custom element name (must hold a hyphen). */
const KEY_RE = /^(?:cover|stats|about|cards|[a-z][a-z0-9]*(?:-[a-z0-9]+)+)$/;
export const HEAD_KEYS = ["cover", "stats", "about", "cards"];

const keys = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((k): k is string => typeof k === "string" && k.length <= 48 && KEY_RE.test(k)))].slice(0, MAX_KEYS) : [];
export const emptyCList = (): CList => ({ order: [], hidden: [] });
export const normCList = (raw: unknown): CList => {
  const r = raw as { order?: unknown; hidden?: unknown } | null;
  return { order: keys(r?.order), hidden: keys(r?.hidden) };
};

export function normalizeCL(raw: unknown): CLayout {
  const r = (raw && typeof raw === "object" ? raw : {}) as { global?: unknown; per?: unknown };
  const per: Record<string, CList> = {};
  if (r.per && typeof r.per === "object") {
    for (const [id, v] of Object.entries(r.per as Record<string, unknown>)) {
      if (Object.keys(per).length >= MAX_PER) break;
      if (/^\d{1,15}$/.test(id)) per[id] = normCList(v);
    }
  }
  return { v: 1, global: normCList(r.global), per };
}

/** The list a community uses: its own when it has one, else the global one. */
export const listFor = (cfg: CLayout, gid: string): CList => (gid && Object.prototype.hasOwnProperty.call(cfg.per, gid) ? cfg.per[gid] : cfg.global);

/** Give `gid` its own list (or drop it with null). The oldest own lists go first past MAX_PER. */
export function setOwn(cfg: CLayout, gid: string, list: CList | null): CLayout {
  const per = { ...cfg.per };
  delete per[gid];
  if (list) {
    const ids = Object.keys(per);
    while (ids.length >= MAX_PER) delete per[ids.shift()!];
    per[gid] = normCList(list);
  }
  return { v: 1, global: cfg.global, per };
}

const T = "html[data-rx-cab] .group-details .tab-content";
const H = ".group-profile-header";
const HEAD: Record<string, string> = { stats: ">.profile-insights-container", about: ">.description-container", cards: ">div:not([class])" };
const sel = (k: string): string | null =>
  k === "cover" ? null : HEAD[k] ? H + HEAD[k] : `${T}>ng-container>${k},${T}>${k}`;

/** CSS for one list ("" = Roblox's page untouched). Placed keys get order 1..n, everything else n+1 (keeps Roblox's order below). */
export function clCss(l: CList): string {
  const out: string[] = [];
  const order = l.order.filter((k) => k !== "cover");
  if (order.length) {
    const n = order.length + 1;
    out.push(`${T}{display:flex;flex-direction:column}${T}>ng-container{display:contents}${T}>*,${T}>ng-container>*,${H}>*{order:${n}}${H}>.group-profile-header-info{order:-1}`);
    order.forEach((k, i) => out.push(`${sel(k)}{order:${i + 1}}`));
  }
  const hid = l.hidden.map((k) => (k === "cover" ? ".group-cover-photo-fullwidth" : sel(k)));
  if (hid.length) out.push(`${hid.join(",")}{display:none!important}`);
  if (l.hidden.includes("cover")) out.push(".profile-header-with-cover{margin-top:0!important}");
  return out.join("\n");
}

/** Home tab of a community page: no hash, or #!/about. */
export const isAboutHash = (hash: string): boolean => !hash || /^#!?\/?about\b/i.test(hash) || !/^#!?\//.test(hash);

/** Editor rows in the order they show now: placed keys first (saved order), then the live rest in Roblox's order. */
export function clEntries<T extends { key: string }>(list: CList, live: T[]): (T & { hidden: boolean })[] {
  const rank = (k: string) => { const i = list.order.indexOf(k); return i < 0 ? list.order.length : i; };
  return live.map((s, i) => ({ s, i })).sort((a, b) => rank(a.s.key) - rank(b.s.key) || a.i - b.i)
    .map(({ s }) => ({ ...s, hidden: list.hidden.includes(s.key) }));
}

/** Save an edited group of rows: their keys in shown order, keeping saved keys this page does not show (another tab or community). */
export function clSave(list: CList, rows: { key: string; hidden: boolean }[], others: { key: string; hidden: boolean }[] = []): CList {
  const shown = [...rows, ...others];
  const live = new Set(shown.map((r) => r.key));
  return normCList({
    order: [...shown.map((r) => r.key), ...list.order.filter((k) => !live.has(k))],
    hidden: [...shown.filter((r) => r.hidden).map((r) => r.key), ...list.hidden.filter((k) => !live.has(k))],
  });
}
