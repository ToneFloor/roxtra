// Adapted from RoValra (GPL-3.0) content/features/catalog/purchasePrompt.js, content/features/games/quickplay.js (paid-access part), content/features/catalog/hiddenCatalog.js, content/features/games/privateGames.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Purchase and visibility helpers. Four small features in one bundle, each only active on the pages it needs:
//  1. "Balance after" in Roblox's purchase confirmation dialog (+ price above balance warning, + with-Plus price).
//  2. Paid-access Robux price on experience cards (charts / discover / home).
//  3. Hidden or moderated catalog items: public details in a compact card under Roblox's "page not found".
//  4. Private / restricted experiences: public details in a card under Roblox's "not accessible" message.
// Read-only: nothing here clicks, confirms or buys. Efficiency: no page-wide observer and no polling. The dialog is found
// after a click on a buy button (one bounded wait, then an observer scoped to the dialog); cards use ONE IntersectionObserver
// with batched requests; the error pages are checked once at load and once more after hydration.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import { hasPlus, metaViewerId, viewerId } from "../shared/session";
import { looksResale, needsPlusLookup, resolveTier, type ShowFor, type Tier, type TierSetting } from "../shared/plus";
import { parseItemPath } from "../shared/itemextras";
import {
  GAMES_BATCH, R, ago, chunk, describePurchase, dialogPlusQuote, fmtDate, freshPrices, gamePathPlaceId, isMissingPage, looksLikeBuyButton,
  normalizeAsset, normalizeBundle, normalizeGame, paidPrices, parseCurrency, parseRap, parseRobuxText, playableIds, playabilityOf, priceInfo,
  thumbState, universeIdOfCard, type HiddenItem,
} from "../shared/buyhelpers";

const CSS = `
.rx-after{margin-top:6px;width:100%;font-size:13px;line-height:1.4;color:var(--rx-text)}
.rx-after .rx-after-main{font-weight:600}
.rx-after.rx-warn .rx-after-main{color:var(--rx-neg)}
.rx-after .rx-after-plus{font-size:12px;font-weight:600;color:var(--rx-pos);margin-top:2px}
/* zero specificity: a host that Roblox already positions keeps its own position; a static one becomes the anchor for the badge */
:where(.rx-paid-host){position:relative}
.rx-paid{position:absolute;left:6px;bottom:6px;z-index:2;display:inline-flex;align-items:center;gap:3px;padding:2px 7px;border-radius:var(--rx-r2);background:rgba(18,18,20,.82);color:#fff;font-size:12px;font-weight:700;line-height:1.3;pointer-events:none;font-variant-numeric:tabular-nums}
.rx-card{box-sizing:border-box;max-width:560px;margin:18px auto;padding:14px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);text-align:left;font-size:14px;line-height:1.45}
.rx-card h3{margin:0 0 8px;font-size:16px;font-weight:700;color:var(--rx-text-strong)}
.rx-card .rx-note{margin:0 0 10px;font-size:12px;color:var(--rx-text-muted)}
.rx-card .rx-body{display:flex;gap:14px;align-items:flex-start}
.rx-card img.rx-thumb{width:110px;height:110px;flex:none;border-radius:var(--rx-r2);object-fit:contain;background:var(--rx-surface-2)}
.rx-card dl{margin:0;display:grid;grid-template-columns:max-content 1fr;gap:3px 12px;min-width:0}
.rx-card dt{color:var(--rx-text-muted)}
.rx-card dd{margin:0;overflow-wrap:anywhere;color:inherit}
.rx-card a{color:var(--rx-link)}
`;

const LOCALE = /^\/[a-z]{2}(?:-[a-z]{2})?(?=\/|$)/i;
// who is looking, and do they have Plus: shared/session.ts (one answer per tab for every bundle)

// ═════════════════════════════════════════════════════════════════════════════
// 1. Balance after purchase
// ═════════════════════════════════════════════════════════════════════════════
// Dialog selectors come from RoValra features/catalog/purchasePrompt.js and core/catalog/purchasePromptItemId.js (production-tested there).
// UNVERIFIED logged in: they need a real purchase dialog, which a logged-out browser cannot open.
const DIALOG_SEL = ".unified-purchase-dialog-content, .foundation-web-dialog-content, .modal-dialog .modal-content, #simplemodal-container .modal-content";
const HEADING_SEL = "#rbx-unified-purchase-heading";
const PRICE_SEL = ".text-robux, .text-robux-lg";
const CONFIRM_SEL = '[data-testid="purchase-confirm-button"], .modal-button.btn-primary-md, #confirm-btn, .modal-footer .btn-primary-md';
const STRIKE_SEL = '[style*="line-through"], s, del, .line-through';
const BUY_KNOWN = '.PurchaseButton, .rbx-gear-passes-purchase, .btn-buy-md, [data-testid="buy-button"], [data-product-id]';
const PLUS_MARK_SEL = '.icon-regular-roblox-plus, [class*="roblox-plus"]';

type DialogRead = { price: number; heading: number | null; host: HTMLElement };

/** The price Roblox shows (not the balance in the heading, not a struck-through original price) and where our line goes. */
function readDialog(dlg: HTMLElement): DialogRead | null {
  const isUnified = dlg.matches(".unified-purchase-dialog-content, .foundation-web-dialog-content") || !!dlg.querySelector(HEADING_SEL);
  if (!isUnified && !dlg.querySelector(CONFIRM_SEL)) return null; // some other modal
  const heading = dlg.querySelector<HTMLElement>(HEADING_SEL);
  let priceEl: HTMLElement | null = null;
  let price: number | null = null;
  for (const el of dlg.querySelectorAll<HTMLElement>(PRICE_SEL)) {
    if (heading?.contains(el) || el.closest(".rx-after") || el.closest(STRIKE_SEL)) continue;
    const p = parseRobuxText(el.textContent);
    if (p !== null) { priceEl = el; price = p; break; }
  }
  if (!priceEl || price === null) return null;
  let balance: number | null = null;
  const hb = heading?.querySelector<HTMLElement>(PRICE_SEL);
  if (hb) balance = parseRobuxText(hb.textContent);
  const host = (dlg.querySelector(".unified-modal-thumbnail-container")?.nextElementSibling as HTMLElement | null)
    ?? priceEl.closest<HTMLElement>(".min-w-0, .modal-body, .modal-message") ?? priceEl.parentElement!.parentElement ?? priceEl.parentElement!;
  return { price, heading: balance, host };
}

/** The dialog's text without the line this script added. */
function ownText(dlg: HTMLElement): string {
  const t = dlg.textContent ?? "";
  const mine = dlg.querySelector(".rx-after")?.textContent ?? "";
  return mine ? t.replace(mine, "") : t;
}

async function liveBalance(): Promise<number | null> {
  const uid = await viewerId();
  if (!uid) return null;
  const r = await rbx<unknown>(`https://economy.roblox.com/v1/users/${uid}/currency`, { ttl: 5_000, retry429: false, mirror: false }).catch(() => null);
  return parseCurrency(r);
}

async function render(dlg: HTMLElement, read: DialogRead, resaleHint: boolean, s: Settings): Promise<void> {
  // The number Roblox prints in the dialog heading is exact and free; only ask the economy API when it is abbreviated.
  const balance = read.heading ?? (await liveBalance());
  if (balance === null || !dlg.isConnected) return;

  let plus: ReturnType<typeof dialogPlusQuote> = null;
  if (s["buy.plusPrice"] !== false) {
    const setting = (["auto", "off", "10", "20"].includes(String(s["plus.tier"])) ? String(s["plus.tier"]) : "auto") as TierSetting;
    const showFor: ShowFor = s["plus.showFor"] === "always" ? "always" : "member";
    if (setting !== "off") {
      const member = needsPlusLookup(setting, showFor) ? await hasPlus() : null;
      const tier: Tier | null = resolveTier({ setting, hasPlus: member, showFor, detected: null });
      const text = ownText(dlg);
      const already = !!dlg.querySelector(PLUS_MARK_SEL) || /\bplus\b/i.test(text); // Roblox itself already shows a Plus discount
      plus = dialogPlusQuote({ price: read.price, tier, resale: resaleHint || looksResale(text), alreadyDiscounted: already });
    }
  }
  if (!dlg.isConnected) return;

  const d = describePurchase({ balance, price: read.price, plus });
  const key = `${read.price}|${balance}|${plus?.plus ?? ""}`;
  let box = dlg.querySelector<HTMLElement>(".rx-after");
  if (box?.dataset.key === key) return;
  if (!box) { box = h("div", { class: "rx-after" }); read.host.append(box); }
  box.dataset.key = key;
  box.classList.toggle("rx-warn", d.warn);
  box.replaceChildren(h("div", { class: "rx-after-main" }, d.text));
  if (d.plusText) box.append(h("div", { class: "rx-after-plus" }, d.plusText));
}

/** Run `fn` now and after each change inside `dlg` (coalesced to one frame), until the dialog leaves the page or `ms` passes. */
function whileOpen(dlg: HTMLElement, fn: () => void, ms: number): void {
  let queued = false;
  const stop = () => { obs.disconnect(); clearTimeout(t); };
  const obs = new MutationObserver(() => {
    if (!dlg.isConnected) { stop(); return; }
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; if (dlg.isConnected) fn(); });
  });
  const t = setTimeout(stop, ms);
  obs.observe(dlg, { childList: true, subtree: true, characterData: true });
  fn();
}

function initBuy(s: Settings): void {
  let busy = false;
  const handled = new WeakSet<Element>();
  document.addEventListener("click", (e) => {
    if (busy) return;
    const btn = (e.target as Element | null)?.closest?.("button, a, [role=button], input[type=button]") as HTMLElement | null;
    if (!btn || btn.closest(DIALOG_SEL)) return; // clicks inside the dialog (including Confirm) are never ours
    if (!btn.matches(BUY_KNOWN) && !looksLikeBuyButton(btn.textContent ?? "")) return;
    const resaleHint = looksResale(btn.closest(".price-row-container, .item-price-container, .store-card, .game-passes-list")?.textContent ?? "");
    busy = true;
    void (async () => {
      try {
        const dlg = await waitFor<HTMLElement>(DIALOG_SEL, 5000); // the dialog opens a moment after the click
        if (!dlg || handled.has(dlg)) return;
        handled.add(dlg);
        let running = false;
        whileOpen(dlg, () => {
          if (running) return;
          const read = readDialog(dlg);
          if (!read) { dlg.querySelector(".rx-after")?.remove(); return; }
          running = true;
          render(dlg, read, resaleHint, s).finally(() => { running = false; });
        }, 60_000);
      } finally { busy = false; }
    })();
  }, { capture: true, passive: true });
}

// ═════════════════════════════════════════════════════════════════════════════
// 2. Paid-access price on game cards
// ═════════════════════════════════════════════════════════════════════════════
// `a.game-card-link` with the universe id as its id attribute: verified on the live logged-out /charts (2026-12-15).
// /home and /discover (logged in) use the same card markup in RoValra; unverified logged in.
// Logged in, /charts uses SDUI tiles instead: `div.sdui-game-tile > a.sdui-game-tile-primary` (absolute href with universeId=...), image in
// `[data-testid="sdui-tile-image-container"]` (source: docs/port/specs/live-selectors.md, owner's live check 2026-12-15; not reproducible logged out).
const CARD_SEL = "a.game-card-link, a.sdui-game-tile-primary";
const TILE_NAME_SEL = ".game-card-name, [data-sdui-text].text-title-medium";
const TILE_IMG_SEL = '.game-card-thumb-container, [data-testid="sdui-tile-image-container"]';
const PAID_TTL = 10 * 60_000;

function initPaid(): void {
  const viewer = metaViewerId();
  const key = viewer && "rx.paid.v2@" + viewer;
  const universe = (a: Element) => universeIdOfCard(a.id, a.getAttribute("href"));
  const known = new Map<number, { price: number; at: number }>(); // universe id -> price to show (0 = nothing to show) and when it was learned
  try {
    const raw = key ? JSON.parse(sessionStorage.getItem(key) ?? "null") : null;
    for (const [k, v] of freshPrices(raw, Date.now(), PAID_TTL)) known.set(k, v);
  } catch { /* corrupt cache */ }
  const persist = () => {
    if (!key) return;
    try {
      const o: Record<string, [number, number]> = {};
      for (const [k, v] of known) o[k] = [v.price, v.at];
      sessionStorage.setItem(key, JSON.stringify(o));
    } catch { /* storage blocked or full */ }
  };

  const waiting = new Map<number, Set<HTMLElement>>();
  let timer = 0;

  const nativePrice = (link: HTMLElement) => {
    const card = link.closest(".game-card-container, .sdui-game-tile, li") ?? link;
    let text = card.textContent ?? "";
    for (const n of card.querySelectorAll(TILE_NAME_SEL)) text = text.replace(n.textContent ?? "", ""); // a game can have "Robux" in its name
    return /\bRobux\b|R\$/.test(text);
  };
  const badge = (link: HTMLElement, price: number) => {
    link.querySelector(".rx-paid")?.remove();
    if (price <= 0 || nativePrice(link)) return;
    // The badge goes inside the image box (inside the link, pointer-events none, so clicks still open the game) and takes no layout space.
    const host = link.querySelector<HTMLElement>(TILE_IMG_SEL) ?? link;
    host.classList.add("rx-paid-host");
    host.append(h("span", { class: "rx-paid", title: `Paid access: ${price.toLocaleString("en-US")} Robux` }, R(price)));
  };

  const flush = async () => {
    timer = 0;
    const batch = [...waiting.entries()];
    waiting.clear();
    for (const part of chunk(batch, GAMES_BATCH)) {
      const ids = part.map(([id]) => id);
      const resp = await rbx<unknown>(`https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`, { ttl: 600_000, retry429: false }).catch(() => null);
      if (resp === null) { // rate limited or offline: leave unmarked and let these cards be looked at again after 30 s (no retry storm)
        const again = part.flatMap(([, links]) => [...links]);
        setTimeout(() => again.forEach((l) => seen.delete(l)), 30_000);
        continue;
      }
      const prices = paidPrices(resp);
      let playable = new Set<number>();
      if (prices.size) {
        // A paid experience the viewer can already play (owned) needs no price tag.
        const pr = await rbx<unknown>(`https://games.roblox.com/v1/games/multiget-playability-status?universeIds=${[...prices.keys()].join(",")}`, { ttl: 300_000, retry429: false, private: true }).catch(() => null);
        playable = playableIds(pr);
      }
      if (viewer !== metaViewerId()) return;
      const now = Date.now();
      for (const [id, links] of part) {
        const price = playable.has(id) ? 0 : prices.get(id) ?? 0;
        known.set(id, { price, at: now });
        for (const l of links) if (l.isConnected && universe(l) === id) badge(l, price);
      }
    }
    persist();
  };

  const io = new IntersectionObserver((entries) => {
    if (viewer !== metaViewerId()) return;
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      const link = e.target as HTMLElement;
      const id = universe(link);
      if (!id) continue;
      const hit = known.get(id);
      if (hit && Date.now() - hit.at < PAID_TTL) { badge(link, hit.price); continue; }
      if (nativePrice(link)) continue;
      const set = waiting.get(id) ?? new Set<HTMLElement>();
      set.add(link); waiting.set(id, set);
      timer ||= window.setTimeout(flush, 150);
    }
  }, { rootMargin: "400px" });

  const seen = new WeakMap<Element, number>();
  const scan = () => {
    for (const a of document.querySelectorAll(CARD_SEL)) {
      const id = universe(a);
      if (seen.get(a) === id) continue;
      a.querySelector(".rx-paid")?.remove();
      if (!id) { seen.delete(a); continue; }
      seen.set(a, id);
      io.observe(a);
    }
  };
  const later = (ms: number) => { let t = 0; return () => { clearTimeout(t); t = window.setTimeout(scan, ms); }; };
  const onScroll = later(250), onClick = later(900);
  // New cards come from scrolling (the page, or a carousel: scroll does not bubble, so capture) or from a click (filters, arrows).
  addEventListener("scroll", onScroll, { capture: true, passive: true });
  document.addEventListener("click", onClick, { capture: true, passive: true });
  // Cards render after hydration: wait (one short-lived observer) for the first, later ones come from the scans above.
  void waitFor(CARD_SEL, 20000).then((first) => { if (first) scan(); });
}

// ═════════════════════════════════════════════════════════════════════════════
// small card builder used by 3 and 4
// ═════════════════════════════════════════════════════════════════════════════
const link = (href: string, text: string) => h("a", { href, target: "_blank", rel: "noopener" }, text);
const creatorEl = (c: { id: number | null; name: string; type: "User" | "Group" } | null) =>
  !c ? "unknown" : c.id ? link(c.type === "Group" ? `/communities/${c.id}` : `/users/${c.id}/profile`, c.type === "Group" ? c.name : `@${c.name}`) : c.name;
const dateEl = (s: string | null) => { const d = fmtDate(s); return d ? `${d} (${ago(s, Date.now())})` : "unknown"; };
const row = (k: string, v: Node | string) => [h("dt", null, k), h("dd", null, v)];

/** Run `probe` now and again after Roblox's page has hydrated (2.5 s, then 6 s); no observer, no polling. `last` is true on the final try. */
function checkTwice(probe: (last: boolean) => boolean): void {
  if (probe(false)) return;
  setTimeout(() => { if (!probe(false)) setTimeout(() => probe(true), 3500); }, 2500);
}

// ═════════════════════════════════════════════════════════════════════════════
// 3. Hidden / moderated catalog items
// ═════════════════════════════════════════════════════════════════════════════
// A hidden or moderated /catalog/{id} is answered with HTTP 404 and Roblox's standard error page (verified live, logged out,
// 2026-12-15, asset 1028604). Selectors are RoValra hiddenCatalog.js ERROR_SEL.
const ERROR_SEL = ".request-error-page-content, .default-error-page, .error-page-container";

async function fetchThumb(kind: "assets" | "bundles", id: number) {
  const url = kind === "assets"
    ? `https://thumbnails.roblox.com/v1/assets?assetIds=${id}&size=420x420&format=Webp`
    : `https://thumbnails.roblox.com/v1/bundles/thumbnails?bundleIds=${id}&size=420x420&format=Webp`;
  for (let i = 0; i < 4; i++) {
    const r = await rbx<{ data?: { state?: string; imageUrl?: string | null }[] }>(url, { ttl: 0, retry429: false }).catch(() => null);
    const row0 = r?.data?.[0];
    if (row0?.state !== "Pending") return thumbState(row0);
    await new Promise((res) => setTimeout(res, 900));
  }
  return thumbState(null);
}

async function showHiddenItem(item: { id: number; type: "Asset" | "Bundle" }): Promise<void> {
  if (document.getElementById("rx-hidden")) return;
  const isBundle = item.type === "Bundle";
  const info: HiddenItem | null = isBundle
    ? normalizeBundle(await rbx<unknown>(`https://catalog.roblox.com/v1/bundles/${item.id}/details`, { ttl: 600_000, retry429: false }).catch(() => null))
    : normalizeAsset(await rbx<unknown>(`https://economy.roblox.com/v2/assets/${item.id}/details`, { ttl: 600_000, retry429: false }).catch(() => null));
  if (!info || document.getElementById("rx-hidden")) return; // Roblox keeps nothing public about it: leave the page as it is

  const [thumb, rap] = await Promise.all([
    fetchThumb(isBundle ? "bundles" : "assets", item.id),
    info.limited ? rbx<unknown>(`https://economy.roblox.com/v1/assets/${item.id}/resale-data`, { ttl: 600_000, retry429: false }).then(parseRap).catch(() => null) : Promise.resolve(null),
  ]);
  const price = priceInfo(info, rap);
  const anchor = document.querySelector(ERROR_SEL) ?? document.getElementById("content");
  if (!anchor || document.getElementById("rx-hidden")) return;

  injectStyle("rx-buy-css", CSS);
  const dl = h("dl", null,
    row("Creator", creatorEl(info.creator)), row("Type", info.type + (info.limited ? " (Limited)" : "")),
    info.created ? row("Created", dateEl(info.created)) : null, info.updated ? row("Updated", dateEl(info.updated)) : null,
    row(price.label, price.value),
    row("Item id", String(info.id)),
  );
  const card = h("section", { class: "rx-card", id: "rx-hidden" },
    h("h3", null, info.name),
    h("p", { class: "rx-note" }, "Roblox no longer shows this item in the marketplace. This is what its public records still say."),
    h("div", { class: "rx-body" }, thumb.url ? h("img", { class: "rx-thumb", src: thumb.url, alt: info.name }) : null, dl),
    thumb.note ? h("p", { class: "rx-note", style: { margin: "10px 0 0" } }, thumb.note) : null,
    info.description ? h("p", { class: "rx-note", style: { margin: "10px 0 0", whiteSpace: "pre-wrap" } }, info.description.slice(0, 400)) : null,
  );
  // Under the error block, so Roblox's own message and buttons stay as they are.
  const block = anchor.closest<HTMLElement>(".request-error-page-content") ?? (anchor as HTMLElement);
  if (block.id === "content") block.append(card); else block.insertAdjacentElement("afterend", card);
}

function initHiddenItem(item: { id: number; type: "Asset" | "Bundle" }): void {
  const nav = performance.getEntriesByType?.("navigation")?.[0] as (PerformanceNavigationTiming & { responseStatus?: number }) | undefined;
  const status = nav?.responseStatus && nav.responseStatus > 0 ? nav.responseStatus : undefined;
  let started = false;
  // A normal item page (HTTP 200) ends here after two cheap selector checks. A 404 gets the card even if Roblox's error markup changes.
  checkTwice((last) => {
    if (started) return true;
    const shown = !!document.querySelector(ERROR_SEL);
    if (isMissingPage(status, shown) !== "yes" || (!shown && !last)) return false;
    started = true;
    void showHiddenItem(item);
    return true;
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// 4. Private / restricted experiences
// ═════════════════════════════════════════════════════════════════════════════
// `#game-details-unavailable-container` and `[data-testid="play-error"]`: verified live, logged out, on /games/134080000
// (an unrated experience: Roblox serves the unavailable shell with HTTP 200). The container comes from RoValra privateGames.js.
const UNAVAILABLE_SEL = "#game-details-unavailable-container";

async function showRestricted(container: HTMLElement): Promise<void> {
  if (document.getElementById("rx-restricted")) return;
  const meta = document.querySelector<HTMLElement>("#game-detail-meta-data");
  const placeId = Number(meta?.dataset.placeId) || gamePathPlaceId(location.pathname);
  let universeId = Number(meta?.dataset.universeId) || 0;
  if (!universeId && placeId) {
    const u = await rbx<{ universeId?: number | null }>(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`, { ttl: 600_000, retry429: false }).catch(() => null);
    universeId = u?.universeId ?? 0;
  }
  if (!universeId) return;

  const [gamesResp, playResp] = await Promise.all([
    rbx<unknown>(`https://games.roblox.com/v1/games?universeIds=${universeId}`, { ttl: 300_000, retry429: false }).catch(() => null),
    rbx<unknown>(`https://games.roblox.com/v1/games/multiget-playability-status?universeIds=${universeId}`, { ttl: 300_000, retry429: false }).catch(() => null),
  ]);
  const g = normalizeGame(gamesResp, universeId);
  const play = playabilityOf(playResp, universeId);
  // The experience record can be a placeholder for a viewer who may not see it. The place's own asset record is separate and still public
  // (live 2026-12-15: name, creator, created, updated for /games/134080000), so use it when the experience record is missing.
  const place = !g && placeId
    ? normalizeAsset(await rbx<unknown>(`https://economy.roblox.com/v2/assets/${placeId}/details`, { ttl: 600_000, retry429: false }).catch(() => null))
    : null;
  const icon = placeId
    ? thumbState((await rbx<{ data?: { state?: string; imageUrl?: string | null }[] }>(`https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${placeId}&size=256x256&format=Webp`, { ttl: 300_000, retry429: false }).catch(() => null))?.data?.[0])
    : thumbState(null);
  if (document.getElementById("rx-restricted") || !container.isConnected) return;

  injectStyle("rx-buy-css", CSS);
  const reason = container.querySelector('[data-testid="play-error"]') ? null : play.text;
  const name = g?.name ?? place?.name ?? null;
  const creator = g?.creator ?? place?.creator ?? null;
  const created = g?.created ?? place?.created ?? null;
  const updated = g?.updated ?? place?.updated ?? null;
  const note = g ? "Public experience details."
    : place ? "Roblox hides this page and its experience record. The place's own public record still says:"
    : "Roblox hides this page and returns no public records for it.";
  const dl = h("dl", null,
    creator ? row("Creator", creatorEl(creator)) : null,
    play.status ? row("Status", play.status) : null,
    created ? row("Created", dateEl(created)) : null,
    updated ? row("Updated", dateEl(updated)) : null,
    g?.visits !== null && g?.visits !== undefined ? row("Visits", g.visits.toLocaleString("en-US")) : null,
    g?.genre ? row("Genre", g.genre) : null,
    g?.price ? row("Paid access", R(g.price)) : null,
    g?.rootPlaceId ? row("Root place", g.rootPlaceId === placeId ? String(g.rootPlaceId) : link(`/games/${g.rootPlaceId}`, String(g.rootPlaceId))) : placeId ? row("Place id", String(placeId)) : null,
    row("Universe id", String(universeId)),
  );
  const card = h("section", { class: "rx-card", id: "rx-restricted" },
    h("h3", null, name ?? "Restricted experience"),
    h("p", { class: "rx-note" }, note + (reason ? ` ${reason}` : "")),
    h("div", { class: "rx-body" }, icon.url ? h("img", { class: "rx-thumb", src: icon.url, alt: name ?? "" }) : null, dl),
  );
  const column = container.querySelector<HTMLElement>(".flex.flex-col.items-center") ?? container;
  column.append(card);
  if ((await loadSettings())["games.restrictedPasses"]) void passesUi().then((m) => m.listPasses(universeId, card)).catch(() => {});
}
const passesUi = () => import(/* @vite-ignore */ chrome.runtime.getURL("content/passes-ui.js")) as Promise<typeof import("./restrictedPasses")>;

function initRestricted(): void {
  let started = false;
  const probe = () => {
    if (started) return true;
    const c = document.querySelector<HTMLElement>(UNAVAILABLE_SEL);
    if (!c) return false;
    started = true;
    void showRestricted(c);
    return true;
  };
  checkTwice(probe);
}

// ── entry ────────────────────────────────────────────────────────────────────
(async () => {
  const s: Settings = await loadSettings();
  const path = location.pathname.replace(LOCALE, "") || "/";
  const on = (id: string) => s[id] !== false;

  if (on("buy.balanceAfter")) { injectStyle("rx-buy-css", CSS); initBuy(s); }
  if (on("games.paidPrice") && /^\/(charts|discover|home)(\/|$)/i.test(path)) { injectStyle("rx-buy-css", CSS); initPaid(); }
  if (on("items.hidden")) {
    const item = parseItemPath(location.pathname);
    if (item) initHiddenItem(item);
  }
  if (on("games.restricted") && gamePathPlaceId(location.pathname) !== null) initRestricted();
  const pass = /^\/game-pass\/(\d{1,15})(?:\/|$)/.exec(path);
  if (pass && on("games.restricted") && on("games.restrictedPasses")) void waitFor<HTMLElement>(".request-error-page-content, .default-error-page, .error-page-container", 8000)
    .then((box) => box && passesUi().then((m) => m.showPass(Number(pass[1]), box))).catch(() => {});
})();
