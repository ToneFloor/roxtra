// The price on games that cost Robux to enter. Only cards near the screen are looked up, 50 at a time, and a game the viewer can already
// play gets no tag.
import { h, type Feature, type Start } from "../../../core";
import { read, viewer } from "../../../core/net";
import { enter, pageCss } from "../../../ui";
import { robux } from "../buy/words";
import { chunk, freshPrices, GAMES_BATCH, paidPrices, playableIds, universeIdOfCard, type Known } from "./prices";

const CARD = "a.game-card-link,a.sdui-game-tile-primary"; // logged out, and Roblox's newer tiles
export const feature: Feature = { on: "games.paidPrice", pages: ["home", "charts"], when: { near: CARD } };

const NAME = ".game-card-name, [data-sdui-text].text-title-medium", PICTURE = '.game-card-thumb-container, [data-testid="sdui-tile-image-container"]';
const TTL = 600_000, AGAIN = 30_000, URLS = "https://games.roblox.com/v1/games";
// zero specificity: a box Roblox positions itself keeps its own position
const CSS = `:where([data-rx-paid]){position:relative}
.rx-paid{position:absolute;left:6px;bottom:6px;z-index:2;padding:2px 8px;border-radius:var(--rx-r1);background:var(--rx-surface-0);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-1);font:600 12px/16px var(--rx-font);font-variant-numeric:tabular-nums;pointer-events:none}`;

export const start: Start = async (ctx) => {
  const me = await viewer();
  if (ctx.signal.aborted) return;
  pageCss(CSS);
  const key = me && `rx.paid.v2@${me}`, universe = (a: Element) => universeIdOfCard(a.id, a.getAttribute("href"));
  let known: Known = new Map(); // price 0: nothing to show
  try { if (key) known = freshPrices(JSON.parse(sessionStorage.getItem(key) ?? "null"), Date.now(), TTL); } catch { /* not ours any more */ }
  const keep = () => { try { if (key) sessionStorage.setItem(key, JSON.stringify(Object.fromEntries([...known].map(([id, v]) => [id, [v.price, v.at]])))); } catch { /* full or blocked */ } };

  /** Roblox shows a price itself. The name does not count: a game can be called "Robux Tycoon". */
  const priced = (link: HTMLElement) => {
    const card = link.closest(".game-card-container, .sdui-game-tile, li") ?? link;
    let text = card.textContent ?? "";
    for (const n of card.querySelectorAll(NAME)) text = text.replace(n.textContent ?? "", "");
    return /\bRobux\b|R\$/.test(text);
  };
  const tag = (link: HTMLElement, price: number) => {
    if (price <= 0 || link.querySelector(".rx-paid") || priced(link)) return;
    const box = link.querySelector<HTMLElement>(PICTURE) ?? link, el = h("span", { class: "rx-paid", title: `Paid access: ${price.toLocaleString("en-US")} Robux` }, robux(price));
    box.setAttribute("data-rx-paid", "");
    box.append(el);
    void enter(el, { from: "fade" });
  };

  const cards = new Map<HTMLElement, number>(), waiting = new Set<HTMLElement>();
  let timer = false;
  const ask = (link: HTMLElement) => { waiting.add(link); if (!timer) { timer = true; ctx.after(150, () => void flush()); } };
  const flush = async () => {
    timer = false;
    const byId = new Map<number, HTMLElement[]>();
    for (const link of waiting) { const id = cards.get(link); if (id) byId.set(id, [...byId.get(id) ?? [], link]); }
    waiting.clear();
    for (const ids of chunk([...byId.keys()], GAMES_BATCH)) {
      const links = ids.flatMap((id) => byId.get(id) ?? []);
      try {
        const prices = await read(ctx, `${URLS}?universeIds=${ids}`, { parse: paidPrices, maxAge: TTL, retry: false });
        const mine = prices.size ? await read(ctx, `${URLS}/multiget-playability-status?universeIds=${[...prices.keys()]}`, { parse: playableIds, private: true, retry: false }).catch(() => new Set<number>()) : null;
        if (ctx.signal.aborted || await viewer() !== me) return;
        const at = Date.now();
        for (const id of ids) known.set(id, { price: mine?.has(id) ? 0 : prices.get(id) ?? 0, at });
        for (const link of links) { const id = cards.get(link); if (id) tag(link, known.get(id)?.price ?? 0); }
      } catch { ctx.after(AGAIN, () => { for (const link of links) if (cards.has(link)) ask(link); }); } // offline or too fast: one more look later
    }
    keep();
  };

  ctx.each<HTMLElement>(CARD, (link) => {
    const id = universe(link);
    if (!id) return;
    cards.set(link, id);
    const off = ctx.near(link, () => {
      if (cards.get(link) !== id) return;
      const hit = known.get(id);
      if (hit && Date.now() - hit.at < TTL) tag(link, hit.price); else if (!priced(link)) ask(link);
    });
    return () => { off(); cards.delete(link); waiting.delete(link); link.querySelector(".rx-paid")?.remove(); };
  }, { attrs: ["href", "id"] });
};
