// Catalog cards (/catalog list): the Owned tick, "12 left" on limited items and a "Hide owned" switch next to the tick.
// Moved from content/btrextras.ts. One batch lookup per ~100 cards answers all three (Roblox's items/details reply carries the
// owned flag and the stock). Efficiency: observers only on the list, requests only for cards on screen, answers kept for the tab.
import { h, injectStyle, waitFor, watchList } from "./dom";
import { icon } from "./icons";
import { rbx } from "./api";
import { viewerId } from "./session";
import { cardItem, itemKey, leftFromBatch, leftText, ownedFromBatch, readOwnedCache, writeOwnedCache, type ItemRef, type Left } from "./itemextras";

export const CARDS_CSS = `
.rx-own-host{position:relative}
.rx-own,.rx-left{position:absolute;z-index:2;display:inline-flex;align-items:center;gap:3px;height:20px;padding:0 7px;border-radius:var(--rx-pill);background:var(--rx-surface-0);box-shadow:var(--rx-shadow-1);font:600 12px/1 var(--rx-font);pointer-events:none;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-own{top:6px;right:6px;color:var(--rx-pos);border:1px solid color-mix(in srgb,var(--rx-pos) 40%,transparent)}
.rx-left{bottom:6px;left:6px;color:var(--rx-text-strong);border:1px solid var(--rx-line-strong)}
.rx-left.rx-out{color:var(--rx-neg)}
.rx-hide-bar{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:13px;color:var(--rx-text-muted)}
.rx-hide-bar button{cursor:pointer;display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:var(--rx-text-strong);font:600 12px/1 var(--rx-font)}
.rx-hide-bar button[aria-pressed=true]{background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary)}
.rx-hide-owned .rx-owned-card{display:none!important}
`;

const OWNED_KEY = "rx.btr.owned";
const HIDE_KEY = "roxtra.catalog.hideOwned";
const IS_OWNED_BUDGET = 60; // per page load, only if Roblox's batch reply has no ownership flag

export type CardOpts = { owned: boolean; hideOwned: boolean; left: boolean };

export async function catalogCards(o: CardOpts): Promise<void> {
  const uid = o.owned ? await viewerId() : null; // logged out: no ticks and nothing to hide; stock still works
  const wantOwned = !!uid;
  if (!wantOwned && !o.left) return;
  const results = await waitFor<HTMLElement>("#results .catalog-item-container, .results-container .catalog-item-container", 25000);
  if (!results) return;
  injectStyle("rx-cards-style", CARDS_CSS);
  const read = () => { try { return uid ? readOwnedCache(sessionStorage.getItem(OWNED_KEY), uid, Date.now()) : {}; } catch { return {}; } };
  let cache = read();
  let budget = IS_OWNED_BUDGET;
  const queue = new Map<string, ItemRef>();
  const asked = new Set<string>(); // keys already sent in a batch on this page (stock is not cached across loads)
  const lefts = new Map<string, Left>();
  let timer = 0;

  const slotOf = (card: HTMLElement) => (card.closest("li") as HTMLElement | null) ?? card;
  const cards = (key: string) => document.querySelectorAll<HTMLElement>(`.catalog-item-container[data-rx-key="${key}"]`);
  const markOwned = (key: string, owned: boolean) => {
    if (!owned || !wantOwned) return;
    cards(key).forEach((card) => {
      const host = card.querySelector<HTMLElement>(".item-card-thumb-container");
      if (!host || host.querySelector(":scope > .rx-own")) return;
      host.classList.add("rx-own-host");
      host.append(h("span", { class: "rx-own", title: "You own this", "aria-label": "Owned" }, icon("check", 12), "Owned"));
      slotOf(card).classList.add("rx-owned-card");
    });
    updateCount();
  };
  const markLeft = (key: string, l: Left) => {
    if (!o.left) return;
    cards(key).forEach((card) => {
      const host = card.querySelector<HTMLElement>(".item-card-thumb-container");
      if (!host || host.querySelector(":scope > .rx-left")) return;
      host.classList.add("rx-own-host");
      host.append(h("span", { class: `rx-left${l.left === 0 ? " rx-out" : ""}`, title: `${l.left.toLocaleString()} of ${l.total.toLocaleString()} copies left`, "aria-label": leftText(l) }, leftText(l)));
    });
  };

  // "Hide owned": a switch above the grid. The choice is remembered (chrome.storage.local) and hides the cards that carry the tick.
  let countEl: HTMLElement | null = null;
  const updateCount = () => { if (countEl) { const n = document.querySelectorAll(".rx-owned-card").length; countEl.textContent = n ? `${n} owned on this page` : ""; } };
  if (wantOwned && o.hideOwned) {
    const on = (await chrome.storage.local.get(HIDE_KEY).catch(() => ({} as Record<string, unknown>)))[HIDE_KEY] === true;
    const btn = h("button", { type: "button", id: "rx-hide-owned", "aria-pressed": String(on), title: "Hide the items you already own from this list" }, "Hide owned") as HTMLButtonElement;
    countEl = h("span", { role: "status" });
    const root = document.documentElement;
    root.classList.toggle("rx-hide-owned", on);
    btn.addEventListener("click", () => {
      const next = btn.getAttribute("aria-pressed") !== "true";
      btn.setAttribute("aria-pressed", String(next));
      root.classList.toggle("rx-hide-owned", next);
      void chrome.storage.local.set({ [HIDE_KEY]: next });
    });
    const grid = results.closest(".results-container, #results") ?? results.parentElement;
    grid?.insertAdjacentElement("beforebegin", h("div", { class: "rx-hide-bar" }, btn, countEl));
  }

  const save = (got: Map<string, boolean>) => {
    try { if (uid) sessionStorage.setItem(OWNED_KEY, writeOwnedCache(read(), got, uid, Date.now())); } catch { /* storage full or blocked */ }
    for (const [k, v] of got) { cache[k] = v; markOwned(k, v); }
  };
  const flush = async () => {
    timer = 0;
    const refs = [...queue.values()].slice(0, 100);
    for (const r of refs) { queue.delete(itemKey(r)); asked.add(itemKey(r)); }
    if (!refs.length) return;
    const batch = await rbx<unknown>("https://catalog.roblox.com/v1/catalog/items/details", {
      method: "POST", body: { items: refs.map((r) => ({ itemType: r.type, id: r.id })) }, ttl: 120_000, retry429: false,
    }).catch(() => null);
    for (const [k, l] of leftFromBatch(batch)) { lefts.set(k, l); markLeft(k, l); }
    if (wantOwned) {
      let got = ownedFromBatch(batch);
      if (!got) { // no ownership flag in the batch: ask per item, within a small per-page budget
        got = new Map();
        for (const r of refs) {
          if (budget <= 0) break;
          if (itemKey(r) in cache) continue;
          budget--;
          const v = await rbx<unknown>(`https://inventory.roblox.com/v1/users/${uid}/items/${r.type}/${r.id}/is-owned`, { ttl: 600_000, retry429: false }).catch(() => null);
          if (typeof v === "boolean") got.set(itemKey(r), v);
        }
      }
      save(got);
    }
    if (queue.size) timer = window.setTimeout(flush, 150);
  };
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const key = (e.target as HTMLElement).dataset.rxKey ?? "";
      const [type, id] = key.split(":");
      // a cached owned answer is enough unless stock is wanted too (stock changes, so it is asked once per page load)
      if (!asked.has(key) && ((o.left && !lefts.has(key)) || (wantOwned && !(key in cache)))) queue.set(key, { type: type as ItemRef["type"], id: Number(id) });
    }
    if (queue.size && !timer) timer = window.setTimeout(flush, 150);
  }, { rootMargin: "300px 0px" });
  const scan = () => {
    cache = read();
    document.querySelectorAll<HTMLElement>(".catalog-item-container").forEach((card) => {
      const ref = cardItem(card.querySelector("a[href]")?.getAttribute("href"));
      const key = ref ? itemKey(ref) : "";
      if (card.dataset.rxKey === key) return;
      card.dataset.rxKey = key;
      card.querySelector(".rx-own, .rx-left")?.remove();
      slotOf(card).classList.remove("rx-owned-card");
      if (!ref) return;
      if (key in cache) markOwned(key, cache[key]);
      if (lefts.has(key)) markLeft(key, lefts.get(key)!);
      io.observe(card);
    });
    updateCount();
  };
  scan();
  const box = results.closest(".results-container, #results")?.parentElement ?? results.parentElement;
  if (box) watchList(box, scan, 250);
}
