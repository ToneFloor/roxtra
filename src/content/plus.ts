// Roblox Plus prices: "With Plus: R$ X (save R$ Y, Z%)" on item pages and a small with-Plus price under card prices
// in catalog / avatar-shop grids. Read-only, and only shown when the viewer has Plus (or "always show" is on).
// Efficiency: the only request is one profile lookup (cached for the tab session) and, for Auto tier on an item page
// of a Plus viewer, the item's own details GET. Grids use ONE IntersectionObserver and cards are priced as they scroll
// into view; new cards are found by debounced scroll/click scans, not by a page-wide MutationObserver and not by polling.
import { loadSettings, type Settings } from "../shared/settings";
import { h, injectStyle, waitFor } from "../shared/dom";
import { getAuthedUserId, rbx } from "../shared/api";
import { parseItemPath, parsePrice, type Details } from "../shared/itemextras";
import {
  detectPlusDiscount, looksResale, parsePlusFlag, plusQuote, resolveTier,
  type Detected, type Quote, type ShowFor, type Tier, type TierSetting,
} from "../shared/plus";

const CSS = `
#rx-plus{margin:4px 0 10px;padding:6px 10px;border-radius:var(--rx-radius,10px);background:var(--color-surface-100,#f5f5f7);color:var(--color-content-default,#333);font-size:14px;max-width:420px}
#rx-plus .rx-plus-main{font-weight:700;color:#2e9e4f;font-variant-numeric:tabular-nums}
#rx-plus .rx-plus-sub{font-size:12px;opacity:.7;margin-top:2px}
.rx-plus-card{font-size:12px;font-weight:600;color:#2e9e4f;font-variant-numeric:tabular-nums;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
`;
const R = (n: number) => `R$ ${Math.round(n).toLocaleString("en-US")}`;
const FLAG_KEY = "rx.plus.flag";

// ── who is looking, and do they have Plus ────────────────────────────────────
async function viewerId(): Promise<number | null> {
  const meta = Number(document.querySelector('meta[name="user-data"]')?.getAttribute("data-userid"));
  if (meta > 0) return meta;
  if (document.querySelector("#wrap.logged-out, body.logged-out")) return null;
  return getAuthedUserId().catch(() => null);
}

/** hasRobloxSubscription for the viewer (true/false), null when logged out or the lookup failed. Cached per tab session. */
async function hasPlus(): Promise<boolean | null> {
  const uid = await viewerId();
  if (!uid) return null;
  try {
    const c = JSON.parse(sessionStorage.getItem(FLAG_KEY) ?? "null") as { uid: number; v: boolean } | null;
    if (c && c.uid === uid && typeof c.v === "boolean") return c.v;
  } catch { /* ignore a corrupt cache */ }
  const r = await rbx<unknown>("https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles", {
    method: "POST", body: { userIds: [uid], fields: ["hasRobloxSubscription"] }, ttl: 600_000, retry429: false,
  }).catch(() => null);
  const v = parsePlusFlag(r, uid);
  if (v !== null) { try { sessionStorage.setItem(FLAG_KEY, JSON.stringify({ uid, v })); } catch { /* storage full or blocked */ } }
  return v;
}

// ── item page ────────────────────────────────────────────────────────────────
// Selectors read from the live logged-out page 2026-12-15: .price-row-container > .price-container-text >
// .item-info-row-container > .price-info > .item-price-value > .text-robux-lg (Buy / Add to cart are siblings in .price-info). Limited items label the row "Best Price"
// and say "See More Resellers" (a resale price, which Plus does not discount).
const PRICE_SEL = ".price-row-container .item-price-value .text-robux-lg";

async function itemPage(item: { id: number; type: "Asset" | "Bundle" }, setting: TierSetting, showFor: ShowFor, plus: boolean | null): Promise<void> {
  const priceEl = await waitFor<HTMLElement>(PRICE_SEL, 20000);
  if (!priceEl) return; // off sale or not hydrated: nothing to discount
  const price = parsePrice(priceEl.textContent ?? "");
  const block = priceEl.closest<HTMLElement>(".price-row-container");
  if (price === null || !block) return;
  const resale = looksResale(block.innerText);

  let detected: Detected | null = null;
  if (setting === "auto" && plus === true && !resale) {
    const d = await rbx<Details>(`https://catalog.roblox.com/v1/catalog/items/${item.id}/details?itemType=${item.type}`, { ttl: 300_000, retry429: false }).catch(() => null);
    detected = detectPlusDiscount(d, price);
  }
  const tier = resolveTier({ setting, hasPlus: plus, showFor, detected });
  if (!tier) return;
  const q = plusQuote({ price, resale, tier, detected });
  if (!q) return; // resale, free or over 1,000,000: no discount applies, so show nothing

  document.getElementById("rx-plus")?.remove();
  // Right under the price number (before Buy / Add to cart), aligned with it.
  const anchor = priceEl.closest<HTMLElement>(".item-price-value") ?? priceEl.parentElement!;
  anchor.insertAdjacentElement("afterend", h("div", { id: "rx-plus" },
    h("div", { class: "rx-plus-main" }, `With Plus: ${R(q.plus)} (save ${R(q.save)}, ${q.pct}%)`),
    h("div", { class: "rx-plus-sub" }, q.applied ? `${tier.label}; Roblox already shows the discounted price` : tier.label)));
}

// ── grids (catalog landing / search, avatar shop) ────────────────────────────
// `.item-card-container` and `.item-card-price .text-robux-tile` verified on the live logged-out /catalog.
// `ul.item-cards-stackable > li.list-item` is the avatar editor list (RoValra avatar/filters.js), unverified logged in.
const CARD_SEL = ".item-card-container, ul.item-cards-stackable > li.list-item";
const PRICED_CARD_SEL = ".item-card-container .text-robux-tile, ul.item-cards-stackable > li.list-item .text-robux-tile";

function cardPrice(card: Element): { price: number; resale: boolean; key: string; host: Element } | null {
  const pe = card.querySelector(".item-card-price .text-robux-tile, .text-robux-tile");
  if (!pe) return null; // owned items in the avatar editor show no price
  const price = parsePrice(pe.textContent ?? "");
  if (price === null) return null;
  const resale = !!card.querySelector('.restriction-icon[class*="limited"]');
  const host = pe.closest(".item-card-price") ?? pe.parentElement!;
  return { price, resale, key: `${card.querySelector("a[href]")?.getAttribute("href") ?? ""}|${price}|${resale}`, host };
}

function grid(tier: Tier): void {
  const rendered = new WeakMap<Element, string>();
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const info = cardPrice(e.target);
      e.target.querySelector(".rx-plus-card")?.remove();
      if (!info) { rendered.set(e.target, ""); continue; } // no price yet (not hydrated, or an owned item): re-checked by the next scan
      rendered.set(e.target, info.key);
      const q: Quote | null = plusQuote({ price: info.price, resale: info.resale, tier });
      if (!q) continue;
      info.host.insertAdjacentElement("afterend", h("div", { class: "rx-plus-card", title: `${tier.label}: save ${R(q.save)} (${q.pct}%)` },
        `${tier.assumed ? "Plus ~" : "Plus "}${R(q.plus)}`));
    }
  }, { rootMargin: "300px" });

  const watching = new WeakSet<Element>();
  const scan = () => {
    for (const card of document.querySelectorAll(CARD_SEL)) {
      const info = cardPrice(card);
      if (!watching.has(card)) { watching.add(card); io.observe(card); continue; }
      // Roblox re-used this card element for another item or price: price it again when it is next visible.
      if (info && rendered.get(card) !== undefined && rendered.get(card) !== info.key) { rendered.delete(card); io.observe(card); }
    }
  };
  const later = (ms: number) => { let t = 0; return () => { clearTimeout(t); t = window.setTimeout(scan, ms); }; };
  const onScroll = later(250), onClick = later(700), onClick2 = later(2200);
  addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("click", () => { onClick(); onClick2(); }, { capture: true, passive: true });
  document.addEventListener("keyup", (e) => { if (e.key === "Enter") { onClick(); onClick2(); } }, { passive: true });
  scan();
  // The first render can still be filling in neighbouring cards: two one-shot rescans, then only user-driven scans.
  setTimeout(scan, 1500); setTimeout(scan, 4000);
}

// ── entry ────────────────────────────────────────────────────────────────────
(async () => {
  const s: Settings = await loadSettings();
  const setting = (["auto", "off", "10", "20"].includes(String(s["plus.tier"])) ? String(s["plus.tier"]) : "auto") as TierSetting;
  const showFor: ShowFor = s["plus.showFor"] === "always" ? "always" : "member";
  if (setting === "off") return;
  const plus = await hasPlus();
  if (plus !== true && showFor !== "always") return; // no Plus: nothing to show, nothing else is fetched or watched
  injectStyle("rx-plus-css", CSS);

  const item = parseItemPath(location.pathname);
  if (item) { await itemPage(item, setting, showFor, plus); return; }
  if (/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/(catalog|my\/avatar)\/?$/i.test(location.pathname)) {
    const tier = resolveTier({ setting, hasPlus: plus, showFor, detected: null });
    if (!tier) return;
    // Wait (one short-lived observer, 20 s) for the first card that already shows a price (Roblox first renders
    // placeholder cards); later cards are found by the scans in grid().
    if (await waitFor(PRICED_CARD_SEL, 20000)) grid(tier);
  }
})();
