// Currently Wearing on /users/:id/profile: a compact, tabbed list in place of Roblox's own carousel, built from Roblox's own item
// card markup, plus the order of the profile's sections. Roblox's carousel stays in the page (only hidden while ours is there), so
// it is what people see if our data fails to load.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { icon } from "../shared/icons";
import { getAvatar, getCatalogDetails, getFriends, thumb, type AvatarAsset } from "../shared/api";
import { CATS_CSS, groupAssets } from "../shared/avatarView";
import { classify, costBreakdown, costLabel, summarizeCost, type Priced } from "../shared/outfitMath";
import { copyButton, outfitsButton, viewOutfits } from "./profileOutfits";

const CSS = `${CATS_CSS}
.profile-content{display:flex;flex-direction:column}
.profile-content>*{order:5;min-width:0}
.profile-content>.profile-currently-wearing{order:1}
.profile-content>.react-friends-carousel-container,.profile-content>#rx-friends{order:2}
.profile-content:has(>.react-friends-carousel-container) #rx-friends{display:none}
.profile-content>.profile-communities{order:3}
.profile-content>.profile-favorite-experiences{order:4}
.profile-content>#rx-pinv{order:9}
.profile-communities .scroll-arrow{top:56px!important;bottom:auto!important}
#rx-friends{margin-bottom:24px;--rx-at:25px}
#rx-friends .rx-wr-head{display:flex;align-items:baseline;gap:12px;margin-bottom:12px}
#rx-friends .rx-wr-head h2{margin:0}
#rx-friends .rx-wr-head a{color:inherit;text-decoration:none}
#rx-friends .rx-wr-head .friends-count{margin-left:4px;color:var(--rx-text-muted);font-weight:500}
#rx-friends .rx-wr-row{gap:8px}
#rx-friends .rx-fr-tile{flex:0 0 100px;display:flex;flex-direction:column;align-items:center;gap:4px;color:var(--rx-text);text-decoration:none;font:400 12px/16px var(--rx-font)}
#rx-friends .rx-fr-tile img{width:90px;height:90px;border-radius:50%;background:var(--rx-surface-3);display:block;object-fit:cover}
#rx-friends .rx-fr-tile span{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.profile-currently-wearing:has(>#rx-wear)>.profile-carousel{display:none}
#rx-wear{margin-bottom:24px}
#rx-wear .rx-wr-head{display:flex;align-items:baseline;gap:12px;margin-bottom:12px}
#rx-wear .rx-wr-head h2{margin:0}
#rx-wear .rx-wr-cost{font:500 13px/1 var(--rx-font);color:var(--rx-text-muted)}
.rx-wr-scroll{position:relative;margin-top:12px}
.rx-wr-row{display:flex;gap:12px;overflow-x:auto;scroll-behavior:smooth;scrollbar-width:none}
.rx-wr-row::-webkit-scrollbar{display:none}
#rx-wear .item-card{flex:0 0 152px;width:152px;height:auto;margin:0;padding:0;float:none;min-width:0}
#rx-wear .item-card-container,#rx-wear .item-card-thumb-container{width:100%;max-width:none;height:auto;max-height:none;margin:0;padding:0}
#rx-wear .thumbnail-2d-container{position:relative;display:block;width:100%;height:auto;aspect-ratio:1}
#rx-wear .thumbnail-2d-container img{display:block;width:100%;height:100%}
#rx-wear .rx-wr-limited{position:absolute;bottom:0;left:0;display:flex;padding:0 9px 0 4px;border-bottom-left-radius:8px;clip-path:polygon(0 0,calc(100% - 8px) 0,100% 100%,0 100%);background:#008542;color:#fff;font:700 10px/14px var(--rx-font);pointer-events:none}
#rx-wear .rx-wr-limited b{margin:0 -9px 0 1px;padding:0 10px;clip-path:polygon(0 0,100% 0,100% 100%,8px 100%);background:#ffe600;color:#171717}
#rx-wear [hidden]{display:none!important}
#rx-wear .item-card-price{min-height:20px;padding:0}
#rx-wear .icon-robux-16x16{margin-left:0}
.rx-wr-scroll .rx-arrow{position:absolute;top:var(--rx-at,56px);width:40px;height:40px;padding:0;border:1px solid rgba(255,255,255,.16);border-radius:50%;background:#202227;color:#f4f4f6;box-shadow:var(--rx-shadow-1);opacity:.9;z-index:5;display:flex;align-items:center;justify-content:center;cursor:pointer}
.rx-wr-scroll [hidden]{display:none!important}
.rx-wr-scroll .rx-arrow:hover{opacity:1}
.rx-wr-scroll .rx-arrow.rx-prev{left:-20px}.rx-wr-scroll .rx-arrow.rx-prev svg{transform:scaleX(-1)}
@media (prefers-reduced-motion:reduce){.rx-wr-row{scroll-behavior:auto}}
.rx-wr-scroll .rx-arrow.rx-next{right:-20px}
`;

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);

function priceLine({ kind, price }: Priced): (Node | string)[] {
  if (kind === "unknown") return [];
  if (kind === "free") return [h("span", { class: "text-robux-tile" }, "Free")];
  if (price == null) return [kind === "limited" ? "Price unavailable" : "Off sale"];
  return [h("span", { class: "icon-robux-16x16" }), h("span", { class: "text-robux-tile" }, price.toLocaleString())];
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

/** A row that scrolls sideways with an arrow on each side, shown only while there is more to see that way (same look as Roblox's Communities arrow). */
function scroller(row: HTMLElement): { el: HTMLElement; ends: () => void } {
  const arrow = (dir: -1 | 1) => h("button", { type: "button", class: `rx-arrow ${dir < 0 ? "rx-prev" : "rx-next"}`, "aria-label": dir < 0 ? "Scroll left" : "Scroll right",
    onclick: () => row.scrollBy({ left: dir * row.clientWidth * 0.8 }) }, icon("chevron-right", 20));
  const prev = arrow(-1), next = arrow(1);
  const ends = () => { prev.hidden = row.scrollLeft < 1; next.hidden = row.scrollLeft + row.clientWidth >= row.scrollWidth - 1; };
  row.addEventListener("scroll", ends, { passive: true });
  new ResizeObserver(ends).observe(row);
  return { el: h("div", { class: "rx-wr-scroll" }, prev, row, next), ends };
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
  const sc = scroller(row);
  const head = h("div", { class: "rx-wr-head" }, h("h2", { class: "content-emphasis text-heading-small padding-none inline-block" }, "Currently Wearing"),
    s["profile.viewOutfits"] !== false ? outfitsButton(s) : null, copyButton(s, s["profile.viewOutfits"] !== false ? "8px" : "auto"));
  const btns = [...tabs.keys()].map((t) => h("button", { type: "button", "aria-pressed": String(t === tab), onclick: () => {
    tab = t;
    btns.forEach((b) => b.setAttribute("aria-pressed", String(b.textContent === t)));
    draw();
  } }, t));
  const draw = () => { row.replaceChildren(...tabs.get(tab)!.map((a) => cards.get(a)!)); row.style.scrollBehavior = "auto"; row.scrollLeft = 0; row.style.scrollBehavior = ""; sc.ends(); };
  draw();

  if (s["profile.prices"]) void getCatalogDetails(assets.map((a) => a.id)).then((d) => {
    for (const [a, c] of cards) {
      const item = d.get(a.id);
      const priced = classify(item);
      c.querySelector(".item-card-price")!.replaceChildren(...priceLine(priced));
      if (priced.kind === "limited") {
        const unique = item?.itemRestrictions?.includes("LimitedUnique");
        c.querySelector(".thumbnail-2d-container")!.append(h("span", {
          class: "rx-wr-limited", role: "img", "aria-label": unique ? "Limited Unique" : "Limited"
        }, "LIMITED", unique && h("b", null, "U")));
      }
    }
    if (!d.size || !s["outfits.cost"]) return;
    const sum = summarizeCost(assets, d);
    const label = costLabel(sum);
    if (label) head.append(h("span", { class: "rx-wr-cost", title: costBreakdown(sum) }, label));
  });
  return h("section", { id: "rx-wear" }, head, tabs.size > 2 ? h("div", { class: "rx-cats", role: "group", "aria-label": "Item category" }, btns) : "", sc.el);
}

/** Roblox's own Friends section is not on every profile. Where it is missing, one row in its style goes between Currently Wearing and Communities;
 *  if Roblox's turns up later, CSS hides ours (never two lists). One friends request and one batched headshot request, both cached. */
async function friendsRow(content: Element) {
  if (await waitFor(".profile-content>.react-friends-carousel-container", 6000)) return;
  const list = (await getFriends(uid).catch(() => null))?.data.slice(0, 100) ?? [];
  if (!list.length) return;
  const row = h("div", { class: "rx-wr-row" }), sc = scroller(row);
  for (const f of list) {
    const img = h("img", { alt: "", loading: "lazy" });
    void thumb("users/avatar-headshot", f.id, "150x150").then((u) => { if (u) img.src = u; });
    row.append(h("a", { class: "rx-fr-tile", href: `https://www.roblox.com/users/${f.id}/profile`, title: f.displayName || f.name }, img, h("span", null, f.displayName || f.name)));
  }
  const section = h("section", { id: "rx-friends" },
    h("div", { class: "rx-wr-head" }, h("a", { href: `https://www.roblox.com/users/${uid}/friends` }, h("h2", { class: "content-emphasis text-heading-small padding-none inline-block" }, "Friends", h("span", { class: "friends-count" }, `(${list.length})`)))),
    sc.el);
  const place = () => { if (!section.isConnected) content.append(section); };
  place(); sc.ends();
  const obs = new MutationObserver(place);
  obs.observe(content, { childList: true });
  setTimeout(() => obs.disconnect(), 20_000);
}

void loadSettings().then(async (s) => {
  if (!uid) return;
  viewOutfits(s);
  if (s["profile.friendsRow"] !== false) void waitFor(".profile-content").then((c) => { if (c) { injectStyle("roxtra-profile", CSS); void friendsRow(c); } });
  if (!s["profile.wearing"]) return;
  injectStyle("roxtra-profile", CSS);
  const HOST = ".profile-content>.profile-currently-wearing";
  const [host, av] = await Promise.all([waitFor(HOST), getAvatar(uid).catch(() => null)]);
  if (!host || !av?.assets?.length) return;
  const section = build(av.assets, s);
  // React owns the host: put ours back if an early re-render drops it
  const place = () => { if (!section.isConnected) document.querySelector(HOST)?.append(section); };
  place();
  const obs = new MutationObserver(place);
  obs.observe(document.querySelector(".profile-content")!, { childList: true, subtree: true });
  setTimeout(() => obs.disconnect(), 20_000);
});
