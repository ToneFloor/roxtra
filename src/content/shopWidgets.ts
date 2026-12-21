// The experience's in-game shop and Roblox's in-game discounts in the Store tab (lazy module content/shopwidgets-ui.js, pages/game.ts,
// store.shopWidgets / store.offers). Read-only: cards link to the pass or product page, nothing is bought here. Requests happen only once the
// Store tab is open; the shop itself only after "Show in-game shop".
// Adapted from RoValra (GPL-3.0) src/content/features/games/tab/Shop.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/games/tab/shopOffers.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx, thumb } from "../shared/api";
import { formatDate } from "../shared/dateFormat";
import { parseOffers, parsePasses, parseProducts, parseShopWidget, priceText, type ShopItem } from "../shared/rovalraGames";
import { gameContext, type GameContext } from "./gameTab";

const CSS = `
#rx-shop{margin:16px 0;clear:both}
#rx-shop h3{margin:0 0 8px;font:700 18px var(--rx-font);color:var(--rx-text-strong)}
#rx-shop button{font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:5px 12px;cursor:pointer}
#rx-shop button[aria-pressed=true]{background:var(--rx-primary);color:var(--rx-on-primary);border-color:var(--rx-brand)}
#rx-shop .rx-sh-offer{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline;margin:0 0 6px;padding:8px 12px;border-radius:var(--rx-r3);background:var(--rx-surface-2)}
#rx-shop .rx-sh-offer b{color:var(--rx-text-strong)}#rx-shop .rx-sh-offer span{font-size:12px;color:var(--rx-text-muted)}
#rx-shop .rx-sh-cats{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}
#rx-shop .rx-sh-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
#rx-shop .rx-sh-card{display:flex;gap:10px;align-items:center;padding:8px;border-radius:var(--rx-r3);background:var(--rx-surface-2);color:inherit;text-decoration:none!important;min-width:0}
#rx-shop .rx-sh-pic{width:56px;height:56px;flex:none;border-radius:var(--rx-r2);background:var(--rx-surface-3);overflow:hidden}#rx-shop .rx-sh-pic img{width:100%;height:100%;object-fit:cover;display:block}
#rx-shop .rx-sh-tx{min-width:0}#rx-shop .rx-sh-tx b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong)}
#rx-shop .rx-sh-msg{color:var(--rx-text-muted);font-size:13px;margin:6px 0}
`;
const APIS = "https://apis.roblox.com";

async function pages(url: (token: string) => string, key: "gamePasses" | "developerProducts", next: "nextPageToken" | "nextPageCursor"): Promise<unknown> {
  const all: unknown[] = [];
  let token = "";
  for (let i = 0; i < 10; i++) {
    const r = await rbx<Record<string, unknown>>(url(token), { private: true, ttl: 120_000, retry429: false });
    all.push(...(Array.isArray(r[key]) ? (r[key] as unknown[]) : []));
    const t = typeof r[next] === "string" ? (r[next] as string) : "";
    if (!t || t === token) break;
    token = t;
  }
  return { [key]: all };
}

const card = (u: number, i: ShopItem) => {
  const pic = h("span", { class: "rx-sh-pic" });
  if (i.iconId) void thumb("assets", i.iconId).then((src) => { if (src) pic.append(h("img", { src, alt: "" })); });
  const href = i.type === "GamePass" ? `https://www.roblox.com/game-pass/${i.id}/-` : `https://www.roblox.com/developer-product/${u}/product/${i.id}`;
  return h("a", { class: "rx-sh-card", href }, pic, h("span", { class: "rx-sh-tx" }, h("b", { title: i.name }, i.name), h("span", null, `${priceText(i.price)} · ${i.type === "GamePass" ? "Pass" : "Product"}`)));
};

async function shop(ctx: GameContext, out: HTMLElement) {
  const u = ctx.universeId;
  out.replaceChildren(h("div", { class: "rx-sh-msg", role: "status" }, "Loading the in-game shop…"));
  try {
    const cats = parseShopWidget(await rbx<unknown>(`${APIS}/marketplace-widgets/v1/widgets/shop-widgets?universeId=${u}&requestId=${crypto.randomUUID()}`, { private: true, ttl: 0, retry429: false }));
    if (!cats.length) { out.replaceChildren(h("div", { class: "rx-sh-msg" }, "This experience has no in-game shop on the website.")); return; }
    const want = (t: string) => cats[0].items.some((i) => i.type === t);
    const [products, passes] = await Promise.all([
      want("Product") ? pages((c) => `${APIS}/developer-products/v2/universes/${u}/developerproducts?limit=400${c ? `&cursor=${encodeURIComponent(c)}` : ""}`, "developerProducts", "nextPageCursor").then(parseProducts) : [],
      want("GamePass") ? pages((c) => `${APIS}/game-passes/v1/universes/${u}/game-passes?pageSize=50&passView=Full${c ? `&pageToken=${encodeURIComponent(c)}` : ""}`, "gamePasses", "nextPageToken").then(parsePasses).catch(() => []) : [],
    ]);
    const byKey = new Map([...products, ...passes].map((i) => [`${i.type}:${i.id}`, i]));
    const grid = h("div", { class: "rx-sh-grid" });
    const btns = cats.map((c) => h("button", { type: "button", "aria-pressed": "false", onclick: () => show(c.id) }, c.name));
    const show = (id: string) => {
      btns.forEach((b, i) => b.setAttribute("aria-pressed", String(cats[i].id === id)));
      const items = cats.find((c) => c.id === id)!.items.flatMap((r) => byKey.get(`${r.type}:${r.id}`) ?? []);
      grid.replaceChildren(...(items.length ? items.map((i) => card(u, i)) : [h("div", { class: "rx-sh-msg" }, "Nothing to show here.")]));
    };
    out.replaceChildren(h("div", { class: "rx-sh-cats" }, ...btns), grid);
    show("all");
  } catch {
    out.replaceChildren(h("div", { class: "rx-sh-msg" }, "Couldn't load the in-game shop."));
  }
}

async function main() {
  const s = await loadSettings();
  const wantShop = !!s["store.shopWidgets"], wantOffers = !!s["store.offers"];
  if (s["store.passes"] === false || (!wantShop && !wantOffers)) return;
  const ctx = await gameContext();
  if (!ctx) return;
  // Roblox's Store pane, or ROXTRA's fallback tab (gamestore.ts)
  const pane = await waitFor<HTMLElement>("#store, #rx-store.tab-pane", 25000);
  if (!pane) return;
  let done = false;
  const load = async () => {
    if (done || document.getElementById("rx-shop")) return;
    done = true;
    injectStyle("roxtra-shopwidgets", CSS);
    const box = h("section", { id: "rx-shop" });
    pane.append(box);
    if (wantOffers) {
      const offers = parseOffers(await rbx<unknown>(`${APIS}/checkout/v1/offers?featureKeys=ROBLOX_SHOP`, { private: true, ttl: 300_000, retry429: false }).catch(() => null), Date.now());
      if (offers.length) box.append(h("h3", null, "In-game discounts"), ...offers.map((o) => h("div", { class: "rx-sh-offer" }, h("b", null, o.title),
        o.body ? h("span", null, o.body) : null, h("span", null, `${o.expires ? `Ends ${formatDate(new Date(o.expires).toISOString(), "absolute")} · ` : ""}Claimed inside the experience`))));
    }
    if (wantShop) {
      const out = h("div");
      const b = h("button", { type: "button", "data-rx": "shop-open" }, "Show in-game shop");
      b.addEventListener("click", () => { b.remove(); void shop(ctx, out); });
      box.append(h("h3", null, "In-game shop"), b, out);
    }
  };
  const open = () => { if (pane.classList.contains("active") || /^#(!\/)?(store|store-tools)$/.test(location.hash)) void load(); };
  document.getElementById("horizontal-tabs")?.addEventListener("click", () => setTimeout(open, 50));
  window.addEventListener("hashchange", open);
  open();
}
void main();
