// Currently Wearing on /users/:id/profile: a compact, tabbed list in place of Roblox's own carousel, built from Roblox's own item
// card markup, plus the order of the profile's sections. Roblox's carousel stays in the page (only hidden while ours is there), so
// it is what people see if our data fails to load.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { getAvatar, getCatalogDetails, thumb, type AvatarAsset, type CatalogItem } from "../shared/api";
import { CATS_CSS, groupAssets } from "../shared/avatarView";
import { classify, costBreakdown, costLabel, summarizeCost } from "../shared/outfitMath";

const CSS = `${CATS_CSS}
.profile-content{display:flex;flex-direction:column}
.profile-content>*{order:4;min-width:0}
.profile-content>.profile-currently-wearing{order:1}
.profile-content>.profile-communities{order:2}
.profile-content>.profile-favorite-experiences{order:3}
.profile-content>#rx-pinv{order:9}
.profile-currently-wearing:has(>#rx-wear)>.profile-carousel{display:none}
#rx-wear{margin-bottom:24px}
#rx-wear .rx-wr-head{display:flex;align-items:baseline;gap:12px;margin-bottom:12px}
#rx-wear .rx-wr-head h2{margin:0}
#rx-wear .rx-wr-cost{font:500 13px/1 var(--rx-font);color:var(--rx-text-muted)}
#rx-wear .rx-wr-all{margin-left:auto;padding:5px 0;border:0;background:none;color:var(--rx-text);font:600 14px/16px var(--rx-font);cursor:pointer}
#rx-wear .rx-wr-all:hover{text-decoration:underline}
#rx-wear .rx-wr-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:12px;margin-top:12px}
#rx-wear .item-card{width:auto;height:auto;margin:0;padding:0;float:none;min-width:0}
#rx-wear .item-card-container,#rx-wear .item-card-thumb-container{width:100%;max-width:none;height:auto;max-height:none;margin:0;padding:0}
#rx-wear .thumbnail-2d-container{display:block;width:100%;height:auto;aspect-ratio:1}
#rx-wear .thumbnail-2d-container img{display:block;width:100%;height:100%}
#rx-wear [hidden]{display:none!important}
#rx-wear .item-card-price{min-height:20px;padding:0}
#rx-wear .icon-robux-16x16{margin-left:0}
`;

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);
const ROWS = 2;

function priceLine(d?: CatalogItem): (Node | string)[] {
  if (!d) return [];
  const c = classify(d);
  if (c.kind === "free") return [h("span", { class: "text-robux-tile" }, "Free")];
  if (!c.price) return [c.kind === "limited" ? "Limited" : "Off sale"];
  return [h("span", { class: "icon-robux-16x16" }), h("span", { class: "text-robux-tile" }, c.price.toLocaleString()), c.kind === "limited" ? " Limited" : ""];
}

/** One item in the markup of Roblox's own profile item cards, so Roblox's stylesheet draws it. */
function card(a: AvatarAsset): HTMLElement {
  const img = h("img", { alt: "", loading: "lazy" });
  void thumb("assets", a.id, "150x150").then((u) => { if (u) img.src = u; });
  return h("div", { class: "item-card profile-item-card" }, h("div", { class: "item-card-container" },
    h("a", { class: "item-card-link", href: `https://www.roblox.com/catalog/${a.id}` },
      h("div", { class: "item-card-thumb-container" }, h("div", { class: "item-card-thumb-container-inner" }, h("span", { class: "thumbnail-2d-container" }, img))),
      h("div", { class: "item-card-caption" },
        h("div", { class: "item-card-name-link" }, h("div", { class: "item-card-name", title: `${a.name} (${a.assetType.name})` }, a.name)),
        h("div", { class: "text-overflow item-card-price font-header-2 text-subheader margin-top-none" })))));
}

function build(assets: AvatarAsset[], s: Settings): HTMLElement {
  // Roblox's editor has one Clothing category; layered clothes belong in it
  const tabs = new Map<string, AvatarAsset[]>([["All", []]]);
  for (const g of groupAssets(assets)) {
    const name = g.title === "Layered clothing" ? "Clothing" : g.title;
    tabs.set(name, [...(tabs.get(name) ?? []), ...g.items]);
    tabs.get("All")!.push(...g.items);
  }
  const cards = new Map(tabs.get("All")!.map((a) => [a, card(a)]));
  let tab = "All", all = false;

  const grid = h("div", { class: "rx-wr-grid" });
  const more = h("button", { type: "button", class: "rx-wr-all", onclick: () => { all = !all; fit(); } });
  const head = h("div", { class: "rx-wr-head" }, h("h2", { class: "content-emphasis text-heading-small padding-none inline-block" }, "Currently Wearing"), more);
  const btns = [...tabs.keys()].map((t) => h("button", { type: "button", "aria-pressed": String(t === tab), onclick: () => {
    tab = t; all = false;
    btns.forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === t)));
    draw();
  } }, t));
  /** Two rows at most, whatever the width, until "Show all". */
  const fit = () => {
    const max = ROWS * getComputedStyle(grid).gridTemplateColumns.split(" ").length, n = grid.children.length;
    [...grid.children].forEach((c, i) => ((c as HTMLElement).hidden = !all && i >= max));
    more.hidden = n <= max;
    more.textContent = all ? "Show less" : `Show all ${n}`;
    more.setAttribute("aria-expanded", String(all));
  };
  const draw = () => { grid.replaceChildren(...tabs.get(tab)!.map((a) => cards.get(a)!)); fit(); };
  draw();
  new ResizeObserver(fit).observe(grid);

  if (s["profile.prices"]) void getCatalogDetails(assets.map((a) => a.id)).then((d) => {
    for (const [a, c] of cards) c.querySelector(".item-card-price")!.replaceChildren(...priceLine(d.get(a.id)));
    if (!d.size || !s["outfits.cost"]) return;
    const sum = summarizeCost(assets, d);
    more.before(h("span", { class: "rx-wr-cost", title: costBreakdown(sum) }, costLabel(sum)));
  });
  return h("section", { id: "rx-wear" }, head, tabs.size > 2 ? h("div", { class: "rx-cats", role: "group", "aria-label": "Item category" }, btns) : "", grid);
}

void loadSettings().then(async (s) => {
  if (!uid || !s["profile.wearing"]) return;
  injectStyle("roxtra-profile", CSS);
  const HOST = ".profile-content>.profile-currently-wearing";
  const [host, av] = await Promise.all([waitFor(HOST), getAvatar(uid).catch(() => null)]);
  if (!host || !av?.assets.length) return;
  const section = build(av.assets, s);
  // React owns the host: put ours back if an early re-render drops it
  const place = () => { if (!section.isConnected) document.querySelector(HOST)?.append(section); };
  place();
  const obs = new MutationObserver(place);
  obs.observe(document.querySelector(".profile-content")!, { childList: true, subtree: true });
  setTimeout(() => obs.disconnect(), 20_000);
});
