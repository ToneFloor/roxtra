// ROXTRA "Limiteds" value card (Rolimons-style, Roblox look): total Value, RAP, number of limiteds and the most valuable
// items (on the profile: as many as fill two rows). NOT a content script: an ES module ("content/limiteds-ui") that
//  - pages/profile.ts loads while profile.limiteds is on: it waits for the profile's sections, adds an empty slot at the end and
//    reads NOTHING until that slot scrolls into view (IntersectionObserver); then one can-view-inventory check (a private
//    inventory shows no card) and one paginated collectibles read (100 per page, at most 10 pages, serial, 429 = wait and retry
//    twice, then stop with what was read);
//  - content/inventory.ts imports for the same card under the title of /users/<id>/inventory (inventory.values), and the
//    inventory panel uses its loader and chips for the Limiteds view.
// Reads are cached for 10 minutes (memory + sessionStorage, 5 users at most) and deduped; Values come from the Rolimons table
// through the background worker (one download per 10 minutes at most, shared with the trade tools). GET only.
import { h, injectStyle, waitFor } from "../shared/dom";
import { ApiError, rbx, thumb } from "../shared/api";
import { loadSettings } from "../shared/settingsCore";
import { sectionHead } from "../shared/sectionHead";
import { canViewUrl, collectiblesUrl } from "../shared/inventory";
import { getRolimons } from "../shared/rolimonsClient";
import { creditParts, rolimonsItemLink, rolimonsPlayerLink, type RolimonsItem } from "../shared/rolimons";
import { readUsdMode, usdText, usdTitle, type UsdMode } from "../shared/limitedUsd";
import { abbr, bestItems, exact, parseCollectibles, slim, unslim, valueRows, valueTotals, type Collectible, type SlimRow, type Valued } from "../shared/values";

const CSS = `
.rx-lv{font:14px/1.4 var(--rx-font);color:var(--rx-text);margin:0 0 24px}
.rx-lv .rx-lv-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px}
.rx-lv .rx-lv-stat{min-width:0;padding:10px 12px;border-radius:var(--rx-r2);background:var(--rx-surface-3)}
.rx-lv .rx-lv-k{display:block;font-size:12px;color:var(--rx-text-muted)}
.rx-lv .rx-lv-n{display:block;font-size:20px;font-weight:700;line-height:28px;color:var(--rx-text-strong);font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rx-lv .rx-lv-usd,.rx-lv .rx-lv-row .rx-lv-usd{display:block;font-size:12px;line-height:16px;color:var(--rx-text-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.rx-lv .rx-lv-best{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px;margin-top:8px}
.rx-lv .rx-lv-it{position:relative;min-width:0;display:flex;flex-direction:column;gap:4px;padding:6px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);color:inherit;text-decoration:none}
.rx-lv .rx-lv-it:hover{background:var(--rx-hover)}
.rx-lv .rx-lv-it[hidden]{display:none}
.rx-lv .rx-lv-th{width:100%;height:auto;aspect-ratio:1;border-radius:var(--rx-r1);background:var(--rx-surface-3);object-fit:cover;display:block}
.rx-lv .rx-lv-nm{font-size:12px;font-weight:600;color:var(--rx-text-strong);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rx-lv .rx-lv-row{display:flex;flex-wrap:wrap;gap:4px;align-items:center;min-width:0}
.rx-lv-v{font:700 13px/18px var(--rx-font);color:var(--rx-text-strong);font-variant-numeric:tabular-nums;white-space:nowrap}
.rx-vchip{display:inline-flex;align-items:center;flex:none;font:600 11px/16px var(--rx-font);padding:0 6px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text);white-space:nowrap}
.rx-vchip[data-tone=pos]{background:var(--rx-pos-soft);color:var(--rx-pos)}
.rx-vchip[data-tone=neg]{background:var(--rx-neg-soft);color:var(--rx-neg)}
.rx-vchip[data-tone=warn]{background:var(--rx-warn-soft);color:var(--rx-warn)}
.rx-lv .rx-lv-rol{position:absolute;top:8px;right:8px;font:600 11px/16px var(--rx-font);padding:0 6px;border-radius:var(--rx-pill);background:var(--rx-surface-0);color:var(--rx-text);text-decoration:none;box-shadow:var(--rx-shadow-1)}
.rx-lv .rx-lv-rol:hover{text-decoration:underline}
.rx-lv .rx-lv-foot{margin-top:8px;font-size:12px;color:var(--rx-text-muted)}
.rx-lv .rx-lv-foot a,.rx-lv .rx-sec-head a{color:inherit;text-decoration:underline;text-underline-offset:2px}
.rx-lv .rx-lv-msg{padding:12px;border-radius:var(--rx-r2);background:var(--rx-surface-3);color:var(--rx-text-muted);font-size:13px}
`;

// ── data ─────────────────────────────────────────────────────────────────────
export type Limiteds = { rows: Collectible[]; complete: boolean; private: boolean; at: number };
const TTL = 10 * 60_000, SS = "rx.lim.", MAX_USERS = 5;
const mem = new Map<number, Promise<Limiteds | null>>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function fromSession(uid: number): Limiteds | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(SS + uid) ?? "null") as { at: number; rows: SlimRow[]; complete: boolean; private: boolean } | null;
    if (!v || !(Date.now() - v.at < TTL && Date.now() >= v.at) || !Array.isArray(v.rows)) return null;
    return { rows: v.rows.map(unslim), complete: !!v.complete, private: !!v.private, at: v.at };
  } catch { return null; }
}
function toSession(uid: number, l: Limiteds) {
  try {
    const keys = Object.keys(sessionStorage).filter((k) => k.startsWith(SS) && k !== SS + uid);
    keys.sort((a, b) => (JSON.parse(sessionStorage.getItem(a) ?? "{}").at ?? 0) - (JSON.parse(sessionStorage.getItem(b) ?? "{}").at ?? 0));
    for (const k of keys.slice(0, Math.max(0, keys.length - (MAX_USERS - 1)))) sessionStorage.removeItem(k);
    sessionStorage.setItem(SS + uid, JSON.stringify({ at: l.at, rows: l.rows.map(slim), complete: l.complete, private: l.private }));
  } catch { /* full or blocked storage: the memory copy still serves this page */ }
}

/** One GET with up to two waits on 429 (Retry-After, 2..30 s). Throws the last error. */
async function get<T>(url: string): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await rbx<T>(url, { ttl: 0, retry429: false }); }
    catch (e) {
      if (!(e instanceof ApiError && e.status === 429) || i >= 2) throw e;
      await sleep(Math.min(30, Math.max(2, e.retryAfter || 2 * 2 ** i)) * 1000);
    }
  }
}

/** A user's limiteds (collectibles), `maxPages` x 100 at most. null = Roblox could not be read at all. Cached 10 min, deduped. */
export function loadLimiteds(uid: number, maxPages = 10, checkPrivacy = true): Promise<Limiteds | null> {
  const hit = mem.get(uid);
  if (hit) return hit;
  const p = (async (): Promise<Limiteds | null> => {
    const old = fromSession(uid);
    if (old && (old.complete || old.private)) return old;
    if (checkPrivacy) {
      // limited to about one call a minute by Roblox: a refusal is not "private", the collectibles read below decides then
      const cv = await rbx<{ canView?: boolean }>(canViewUrl(uid), { private: true, ttl: 300_000, retry429: false }).catch(() => null);
      if (cv?.canView === false) { const l = { rows: [], complete: true, private: true, at: Date.now() }; toSession(uid, l); return l; }
    }
    const rows: Collectible[] = [];
    let cursor: string | null = null, complete = false;
    try {
      for (let page = 0; page < maxPages; page++) {
        const got = parseCollectibles(await get<unknown>(collectiblesUrl(uid, cursor)));
        if (!got) break;
        rows.push(...got.rows);
        cursor = got.next;
        if (!cursor) { complete = true; break; }
      }
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) { const l = { rows: [], complete: true, private: true, at: Date.now() }; toSession(uid, l); return l; }
      if (!rows.length) return null;
    }
    const l = { rows, complete, private: false, at: Date.now() };
    toSession(uid, l);
    return l;
  })();
  mem.set(uid, p);
  p.then((v) => { if (!v) mem.delete(uid); }, () => mem.delete(uid));
  return p;
}

/** Rolimons rows for many ids (the worker takes 400 per message). null = no Rolimons data at all. */
export async function rolimonsFor(ids: number[]): Promise<{ items: Map<number, RolimonsItem>; fetchedAt: number; stale: boolean } | null> {
  const want = [...new Set(ids)];
  const items = new Map<number, RolimonsItem>();
  let fetchedAt = 0, stale = false, ok = false;
  for (let i = 0; i < want.length; i += 400) {
    const r = await getRolimons(want.slice(i, i + 400));
    if (!r) continue;
    ok = true; fetchedAt = r.fetchedAt; stale ||= r.stale;
    r.items.forEach((v, k) => items.set(k, v));
  }
  return ok ? { items, fetchedAt, stale } : null;
}

// ── UI ───────────────────────────────────────────────────────────────────────
const tone = (d: string | null) => (d === "Amazing" || d === "High" ? "pos" : d === "Low" || d === "Terrible" ? "neg" : "");
/** Small chips for one item: Value first, then the first flag, then demand. Shared with the inventory panel. */
export function valueChips(r: Pick<Valued, "value" | "source" | "demand" | "flags" | "rap">, withValue = true): HTMLElement[] {
  const out: HTMLElement[] = [];
  if (withValue && r.value) out.push(h("span", { class: "rx-vchip", "data-v": "", title: `${r.source === "value" ? "Rolimons Value" : "No Rolimons Value: RAP"} ${exact(r.value)}` }, `${r.source === "value" ? "Val" : "RAP"} ${abbr(r.value)}`));
  const f = r.flags[0];
  if (f) out.push(h("span", { class: "rx-vchip", "data-tone": f === "Projected" ? "neg" : "warn", title: f === "Projected" ? "Projected: its RAP is being pushed up and is not trusted" : f }, f));
  if (r.demand) out.push(h("span", { class: "rx-vchip", "data-tone": tone(r.demand), title: `Demand: ${r.demand}` }, r.demand));
  return out;
}
export const injectValuesCss = () => injectStyle("rx-lv-style", CSS);

let usd: UsdMode = "off"; // limiteds.usd, read before the first card is drawn
void readUsdMode().then((m) => { usd = m; });
const usdLine = (n: number) => { const t = usdText(n, usd); return t ? h("span", { class: "rx-lv-usd", title: usdTitle(usd) }, t) : null; };
const stat = (k: string, n: number, money = true) =>
  h("div", { class: "rx-lv-stat", title: money ? exact(n) : n.toLocaleString("en-US") }, h("span", { class: "rx-lv-k" }, k), h("span", { class: "rx-lv-n" }, money ? abbr(n) : n.toLocaleString("en-US")), money ? usdLine(n) : null);

function bestTile(b: { row: Valued; copies: number }): HTMLElement {
  const r = b.row;
  const img = h("img", { class: "rx-lv-th", alt: "", loading: "lazy", width: 150, height: 150 });
  thumb("assets", r.assetId, "150x150").then((u) => { if (u) img.src = u; }).catch(() => {});
  const tip = [r.name, `Value ${r.rolValue ? exact(r.rolValue) : "none"}`, `RAP ${r.rap ? exact(r.rap) : "none"}`, r.demand && `Demand ${r.demand}`, r.trend && `Trend ${r.trend}`,
    r.serial && `Serial #${r.serial.toLocaleString("en-US")}`, b.copies > 1 && `${b.copies} copies`].filter(Boolean).join("\n");
  return h("div", { class: "rx-lv-it", "data-asset": String(r.assetId) },
    h("a", { href: `https://www.roblox.com/catalog/${r.assetId}/`, title: tip, style: { display: "contents", color: "inherit", textDecoration: "none" } },
      img, h("span", { class: "rx-lv-nm" }, r.name),
      h("span", { class: "rx-lv-row" }, h("span", { class: "rx-lv-v", title: exact(r.value) }, abbr(r.value)), ...valueChips(r, false)), usdLine(r.value)),
    h("a", { class: "rx-lv-rol", href: rolimonsItemLink(r.assetId), target: "_blank", rel: "noopener noreferrer", title: "Open on Rolimons" }, b.copies > 1 ? `x${b.copies} · Rolimons` : "Rolimons"));
}

/** maxRows > 0: the grid keeps as many tiles as fill that many rows at its current width (owner 2026-12-19: five tiles left most of
 *  a wide profile row empty), re-checked when the card is resized. */
function fitRows(grid: HTMLElement, maxRows: number): HTMLElement {
  if (maxRows > 0) new ResizeObserver(() => {
    const cols = getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length || 1;
    [...grid.children].forEach((t, i) => { (t as HTMLElement).hidden = i >= cols * maxRows; });
  }).observe(grid);
  return grid;
}

/** The card's body for a finished read. Exported for the inventory page and panel. */
export function limitedsBody(l: Limiteds, rol: Awaited<ReturnType<typeof rolimonsFor>>, best = 5, maxRows = 0): HTMLElement[] {
  if (l.private) return [h("div", { class: "rx-lv-msg" }, "This inventory is private.")];
  if (!l.rows.length) return [h("div", { class: "rx-lv-msg" }, "No limiteds.")];
  const rows = valueRows(l.rows, rol?.items ?? new Map()), t = valueTotals(rows);
  const top = bestItems(rows, best);
  const [lead, link, tail] = rol ? creditParts(Date.now(), rol.fetchedAt, rol.stale) : ["", "", ""];
  const out: (HTMLElement | null)[] = [
    h("div", { class: "rx-lv-stats" }, stat(rol ? "Value" : "Value (RAP only)", t.value), stat("RAP", t.rap), stat("Limiteds", t.count, false)),
    top.length ? fitRows(h("div", { class: "rx-lv-best", "aria-label": "Most valuable items" }, ...top.map(bestTile)), maxRows) : null,
    h("div", { class: "rx-lv-foot" },
      rol ? [lead, h("a", { href: "https://www.rolimons.com/", target: "_blank", rel: "noopener noreferrer" }, link), tail, ". "] : "Rolimons values are not available right now; totals use RAP. ",
      l.complete ? "" : `Counted the first ${l.rows.length.toLocaleString("en-US")} limiteds. `,
      t.projected ? `${t.projected} projected (RAP pushed up). ` : "",
      t.unpriced ? `${t.unpriced} with no price.` : ""),
  ];
  return out.filter((x): x is HTMLElement => !!x);
}

/** Build the whole card into `card` (header + body). `uid` for the Rolimons player link. false = nothing to show (remove the card). */
export async function fillCard(card: HTMLElement, uid: number, title: string, maxPages: number): Promise<boolean> {
  injectValuesCss();
  usd = await readUsdMode();
  const link = h("a", { href: rolimonsPlayerLink(uid), target: "_blank", rel: "noopener noreferrer", style: { fontSize: "14px" } }, "Open on Rolimons");
  card.replaceChildren(sectionHead(title, "Limiteds value", [link]), h("div", { class: "rx-lv-msg" }, "Loading limiteds…"));
  const l = await loadLimiteds(uid, maxPages);
  if (!l || l.private || !l.rows.length) return false; // unreadable, private or none: no card at all (a profile needs no error box)
  const rol = await rolimonsFor(l.rows.map((r) => r.assetId));
  card.replaceChildren(card.firstElementChild!, ...limitedsBody(l, rol, 24, 2));
  return true;
}

// ── profile: lazy, only once the slot is on screen ──
async function profile(uid: number) {
  const s = await loadSettings();
  if (!s["profile.limiteds"]) return;
  const host = await waitFor<HTMLElement>(".profile-content", 25_000);
  if (!host || document.getElementById("rx-limiteds")) return;
  const card = h("section", { id: "rx-limiteds", class: "rx-lv", style: { minHeight: "1px" } });
  host.append(card);
  // Roblox renders the profile's sections over the first seconds, so a slot at the end can be "on screen" for a moment while
  // the page is still short: that alone does not count. It loads once the page was scrolled, or once it is still in view after
  // the page had 4 s to settle (a really short profile).
  let done = false, inView = false;
  const go = () => {
    if (done) return;
    done = true; io.disconnect(); removeEventListener("scroll", onScroll);
    void fillCard(card, uid, "Limiteds", 10).then((shown) => { if (!shown) card.remove(); }, () => card.remove());
  };
  const near = () => card.getBoundingClientRect().top < innerHeight + 200;
  const onScroll = () => { if (inView || near()) go(); };
  const io = new IntersectionObserver((ents) => { inView = ents.some((e) => e.isIntersecting); if (inView && scrollY > 0) go(); }, { rootMargin: "200px 0px" });
  io.observe(card);
  addEventListener("scroll", onScroll, { passive: true });
  setTimeout(() => { if (near()) go(); }, 4000);
}
const prof = /^\/(?:[a-z]{2}(?:-[a-z]{2,4})?\/)?users\/(\d+)\/profile/i.exec(location.pathname);
if (prof) void profile(Number(prof[1]));
