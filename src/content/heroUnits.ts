// Marketplace hero banners (catalog.heroUnits, default OFF: adds large banners). Lazy module content/hero-ui.js, imported by
// pages/catalog.ts. Only on the Marketplace landing page (no search, no filter chosen), logged in; one widgets read, then one
// catalog details batch and thumbnails for the items shown.
// Adapted from RoValra (GPL-3.0) src/content/features/catalog/heroUnits.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { rbx, thumb } from "../shared/api";
import { viewerId } from "../shared/session";
import { remainingText } from "../shared/itemextras";
import { HERO_SIZE, parseHeroes, type Hero, type HeroItem } from "../shared/rovalraMkt";

const CSS = `
#rx-hero{display:flex;flex-direction:column;gap:12px;margin:0 0 16px}
.rx-hero{display:flex;flex-wrap:wrap;gap:16px;align-items:center;padding:16px;border-radius:var(--rx-r2);background:var(--rx-surface-2) center/cover no-repeat;color:var(--rx-text-strong)}
.rx-hero.rx-pic{color:#fff;text-shadow:0 1px 4px rgba(0,0,0,.8);box-shadow:inset 0 0 0 1000px rgba(0,0,0,.35)}
.rx-hero-info{flex:1 1 220px;min-width:0}
.rx-hero-info h2{margin:0;font:700 22px/1.25 var(--rx-font);color:inherit}
.rx-hero-info p{margin:6px 0 0;font:14px/1.4 var(--rx-font)}
.rx-hero-end{display:inline-block;margin-top:8px;padding:2px 10px;border-radius:var(--rx-pill);background:var(--rx-surface-0);color:var(--rx-text-strong);text-shadow:none;font:600 12px/18px var(--rx-font)}
.rx-hero-items{display:flex;gap:8px;overflow-x:auto;max-width:100%}
.rx-hero-item{flex:none;width:112px;padding:6px;border-radius:var(--rx-r2);background:var(--rx-surface-0);color:var(--rx-text-strong)!important;text-shadow:none;text-decoration:none!important;font:600 12px/1.3 var(--rx-font)}
.rx-hero-item:hover{background:var(--rx-hover)}
.rx-hero-item .rx-hero-thumb{display:block;width:100%;aspect-ratio:1;border-radius:var(--rx-r1);background:var(--rx-surface-3);object-fit:contain}
.rx-hero-item span{display:block;margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-hero-item small{display:block;color:var(--rx-text-muted);font-weight:500}
`;

const theme = () => (document.body.classList.contains("light-theme") ? "light" : "dark");
const landing = () => /^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/catalog\/?$/i.test(location.pathname) && !location.search
  && !document.querySelector(".catalog-search-options-top-bar .filter-select.selected");
const image = (id: number) => `https://assetdelivery.roblox.com/v1/asset/?id=${id}`;

type Row = { id: number; itemType?: string; name?: string; price?: number; lowestPrice?: number; priceStatus?: string };
async function names(items: HeroItem[]): Promise<Map<string, Row>> {
  const r = await rbx<{ data?: Row[] }>("https://catalog.roblox.com/v1/catalog/items/details", {
    method: "POST", body: { items: items.map((i) => ({ itemType: i.type, id: i.id })) }, ttl: 300_000, retry429: false,
  }).catch(() => null);
  return new Map((r?.data ?? []).map((d) => [`${d.itemType === "Bundle" ? "Bundle" : "Asset"}:${d.id}`, d]));
}
const bundleThumb = (id: number) => rbx<{ data?: { imageUrl?: string }[] }>(
  `https://thumbnails.roblox.com/v1/bundles/thumbnails?bundleIds=${id}&size=150x150&format=Webp`, { ttl: 300_000, retry429: false })
  .then((r) => r.data?.[0]?.imageUrl ?? null).catch(() => null);

function card(i: HeroItem, d: Row | undefined): HTMLElement {
  const ph = h("div", { class: "rx-hero-thumb" });
  void (i.type === "Asset" ? thumb("assets", i.id) : bundleThumb(i.id)).then((u) => { if (u) ph.replaceWith(h("img", { class: "rx-hero-thumb", src: u, alt: "" })); });
  const p = d?.priceStatus === "Off Sale" ? "Off sale" : (d?.lowestPrice ?? d?.price);
  const price = typeof p === "number" ? (p === 0 ? "Free" : `R$ ${p.toLocaleString()}`) : p ?? "";
  return h("a", { class: "rx-hero-item", href: `/${i.type === "Bundle" ? "bundles" : "catalog"}/${i.id}`, title: d?.name ?? "" },
    ph, h("span", null, d?.name ?? "View item"), h("small", null, price));
}

function banner(u: Hero, rows: Map<string, Row>): HTMLElement {
  const end = Date.parse(u.until);
  const box = h("div", { class: `rx-hero${u.bg ? " rx-pic" : ""}` },
    h("div", { class: "rx-hero-info" },
      h("h2", null, u.title), u.text ? h("p", null, u.text) : null,
      end > Date.now() ? h("span", { class: "rx-hero-end", title: new Date(end).toLocaleString() }, `Ends in ${remainingText(end - Date.now())}`) : null),
    h("div", { class: "rx-hero-items" }, u.items.map((i) => card(i, rows.get(`${i.type}:${i.id}`)))));
  if (u.bg) box.style.backgroundImage = `url("${image(u.bg)}")`;
  return box;
}

async function main() {
  const s = await loadSettings();
  if (!s["catalog.heroUnits"] || !landing() || !(await viewerId())) return;
  const anchor = await waitFor<HTMLElement>(".organic-items-wrapper, .catalog-results", 15_000);
  if (!anchor || !landing()) return;
  const resp = await rbx<unknown>(`https://apis.roblox.com/marketplace-widgets/v1/widgets?screenSize=${HERO_SIZE}&context=catalog-tab:all&requestId=${crypto.randomUUID()}`,
    { private: true, ttl: 0, retry429: false }).catch(() => null);
  const heroes = parseHeroes(resp, theme());
  if (!heroes.length) return;
  injectStyle("roxtra-hero", CSS);
  const rows = await names(heroes.flatMap((u) => u.items));
  const host = h("div", { id: "rx-hero" }, heroes.map((u) => banner(u, rows)));
  const place = () => {
    const a = document.querySelector<HTMLElement>(".organic-items-wrapper, .catalog-results");
    host.hidden = !landing();
    if (a && !host.hidden && a.previousElementSibling !== host) a.before(host);
  };
  place();
  watchList(document.querySelector("#content") ?? document.body, place, 200, ["class"]);
}

void main();
