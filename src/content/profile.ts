// Currently Wearing on /users/:id/profile: a compact, tabbed list in place of Roblox's own carousel, built from Roblox's own item
// card markup, plus the order of the profile's sections. Roblox's carousel stays in the page (only hidden while ours is there), so
// it is what people see if our data fails to load.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import { getAvatar, getCatalogDetails, thumb, type AvatarAsset, type CatalogItem } from "../shared/api";
import { CATS_CSS, groupAssets } from "../shared/avatarView";
import { classify, costBreakdown, costLabel, summarizeCost } from "../shared/outfitMath";

const CSS = `${CATS_CSS}
.profile-content{display:flex;flex-direction:column}
.profile-content>*{order:5;min-width:0}
.profile-content>.profile-currently-wearing{order:1}
.profile-content>.react-friends-carousel-container{order:2}
.profile-content>.profile-communities{order:3}
.profile-content>.profile-favorite-experiences{order:4}
.profile-content>#rx-pinv{order:9}
.profile-communities .scroll-arrow{top:56px!important;bottom:auto!important}
.profile-currently-wearing:has(>#rx-wear)>.profile-carousel{display:none}
#rx-wear{margin-bottom:24px}
#rx-wear .rx-wr-head{display:flex;align-items:baseline;gap:12px;margin-bottom:12px}
#rx-wear .rx-wr-head h2{margin:0}
#rx-wear .rx-wr-cost{font:500 13px/1 var(--rx-font);color:var(--rx-text-muted)}
#rx-wear .rx-wr-scroll{position:relative;margin-top:12px}
#rx-wear .rx-wr-row{display:flex;gap:12px;overflow-x:auto;scroll-behavior:smooth;scrollbar-width:none}
#rx-wear .rx-wr-row::-webkit-scrollbar{display:none}
#rx-wear .item-card{flex:0 0 152px;width:152px;height:auto;margin:0;padding:0;float:none;min-width:0}
#rx-wear .item-card-container,#rx-wear .item-card-thumb-container{width:100%;max-width:none;height:auto;max-height:none;margin:0;padding:0}
#rx-wear .thumbnail-2d-container{display:block;width:100%;height:auto;aspect-ratio:1}
#rx-wear .thumbnail-2d-container img{display:block;width:100%;height:100%}
#rx-wear [hidden]{display:none!important}
#rx-wear .item-card-price{min-height:20px;padding:0}
#rx-wear .icon-robux-16x16{margin-left:0}
#rx-wear .rx-arrow{position:absolute;top:56px;width:40px;height:40px;padding:0;border:1px solid rgba(255,255,255,.16);border-radius:50%;background:#202227;color:#f4f4f6;box-shadow:var(--rx-shadow-1);opacity:.9;z-index:5;display:flex;align-items:center;justify-content:center;cursor:pointer}
#rx-wear .rx-arrow:hover{opacity:1}
#rx-wear .rx-arrow.rx-prev{left:-20px}#rx-wear .rx-arrow.rx-prev svg{transform:scaleX(-1)}
@media (prefers-reduced-motion:reduce){#rx-wear .rx-wr-row{scroll-behavior:auto}}
#rx-wear .rx-arrow.rx-next{right:-20px}
`;

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);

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
  let tab = "All";

  const row = h("div", { class: "rx-wr-row" });
  const arrow = (dir: -1 | 1) => h("button", { type: "button", class: `rx-arrow ${dir < 0 ? "rx-prev" : "rx-next"}`, "aria-label": dir < 0 ? "Scroll left" : "Scroll right",
    onclick: () => row.scrollBy({ left: dir * row.clientWidth * 0.8 }) }, icon("chevron-right", 20));
  const prev = arrow(-1), next = arrow(1);
  /** An arrow shows only while there is more to scroll to on its side. */
  const ends = () => { prev.hidden = row.scrollLeft < 1; next.hidden = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1; };
  row.addEventListener("scroll", ends, { passive: true });
  new ResizeObserver(ends).observe(row);
  const head = h("div", { class: "rx-wr-head" }, h("h2", { class: "content-emphasis text-heading-small padding-none inline-block" }, "Currently Wearing"));
  const btns = [...tabs.keys()].map((t) => h("button", { type: "button", "aria-pressed": String(t === tab), onclick: () => {
    tab = t;
    btns.forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === t)));
    draw();
  } }, t));
  const draw = () => { row.replaceChildren(...tabs.get(tab)!.map((a) => cards.get(a)!)); row.style.scrollBehavior = "auto"; row.scrollLeft = 0; row.style.scrollBehavior = ""; ends(); };
  draw();

  if (s["profile.prices"]) void getCatalogDetails(assets.map((a) => a.id)).then((d) => {
    for (const [a, c] of cards) c.querySelector(".item-card-price")!.replaceChildren(...priceLine(d.get(a.id)));
    if (!d.size || !s["outfits.cost"]) return;
    const sum = summarizeCost(assets, d);
    head.append(h("span", { class: "rx-wr-cost", title: costBreakdown(sum) }, costLabel(sum)));
  });
  return h("section", { id: "rx-wear" }, head, tabs.size > 2 ? h("div", { class: "rx-cats", role: "group", "aria-label": "Item category" }, btns) : "", h("div", { class: "rx-wr-scroll" }, prev, row, next));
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
