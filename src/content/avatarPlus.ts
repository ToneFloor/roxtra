// Helpers on Roblox's own avatar editor (/my/avatar), ported from RoValra. Lazy module content/avatarplus-ui.js, imported by
// pages/avatar.ts only when Roblox's editor is what you see (not the ROXTRA Avatar Editor) and one of its switches is on.
//   avatar.stickyPreview - the preview column follows you while the item grid scrolls
//   avatar.gridSearch    - a search box over the item grid (the loaded cards; no request)
//   avatar.gridFilters   - creator / price / on sale / Limited filters (one batched catalog details read, only when a filter is used)
//   avatar.r6NoWarn      - answers Roblox's "switch to R6?" warning for you, only right after your own click on the R6 switch (default OFF)
// Adapted from RoValra (GPL-3.0) src/content/features/avatar/R6Warning.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/avatar/filters.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Differences: no page-wide observer, no RoValra art or UI kit, no "effects" filter (RoValra downloads every item's file for it).
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, watchList } from "../shared/dom";
import { rbx } from "../shared/api";
import { filtersActive, itemKey, matchesSearch, NO_FILTERS, parseItemFacts, passesFilters, priceInput, type GridFilters, type ItemFacts, type ItemRef } from "../shared/rovalraAvcr";

const CSS = `
.rx-gs{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0;clear:both;font-family:var(--rx-font)}
.rx-gs input,.rx-gs select,.rx-gs button{height:32px;box-sizing:border-box;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-surface-1);color:var(--rx-text-strong);font:500 13px var(--rx-font);padding:0 10px}
.rx-gs input[type=search]{flex:1;min-width:140px}
.rx-gs input[inputmode=numeric]{width:96px}
.rx-gs button{cursor:pointer;font-weight:600}
.rx-gs button[aria-expanded=true],.rx-gs button[data-rx-on]{border-color:var(--rx-emph)}
.rx-gs .rx-gs-f{display:flex;flex-wrap:wrap;gap:8px;width:100%;align-items:center}
.rx-gs .rx-gs-f[hidden]{display:none}
.rx-gs label{display:inline-flex;align-items:center;gap:6px;color:var(--rx-text-strong);font-size:13px;margin:0}
.rx-gs label input{height:auto}
.rx-gs-note{color:var(--rx-text-muted);font-size:12px;width:100%}
.rx-gs-note:empty{display:none}
li.rx-gs-hide{display:none!important}
`;

const SWITCH = ".avatar-type-toggle-scale button[role=switch]";
const DIALOG = ".foundation-web-dialog-overlay";
const CARD = "li.item-card";
const LIST = "ul.item-cards-stackable";

// ── R6 warning ──
function r6() {
  document.addEventListener("click", (e) => {
    if (!e.isTrusted || !(e.target as Element | null)?.closest?.(SWITCH)) return;
    let done = false;
    const answer = () => {
      if (done) return;
      for (const d of document.querySelectorAll<HTMLElement>(DIALOG)) {
        const ok = d.querySelector<HTMLElement>("button.bg-action-emphasis");
        if (!ok || !/\bR6\b/.test(d.textContent ?? "")) continue;
        done = true; mo.disconnect();
        d.style.visibility = "hidden";
        ok.click();
        // RoValra: flip 2D/3D and back so the preview redraws with the new rig
        setTimeout(() => {
          const t = document.querySelector<HTMLElement>(".toggle-three-dee");
          if (!t) return;
          const was = t.textContent?.trim();
          t.click();
          setTimeout(() => { if (t.textContent?.trim() !== was) t.click(); }, 150);
        }, 200);
        return;
      }
    };
    const mo = new MutationObserver(answer);
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => mo.disconnect(), 1500); // only the dialog this click opened
  }, true);
}

// ── sticky preview ──
function sticky() {
  let off = 0, frame = 0;
  const update = () => {
    frame = 0;
    const el = document.querySelector<HTMLElement>(".left-wrapper");
    const row = (el?.closest(".left-wrapper-placeholder") ?? el)?.parentElement;
    if (!el || !row) return;
    const pos = getComputedStyle(el).position;
    if (pos === "fixed" || pos === "sticky") return; // Roblox already pins it
    const r = el.getBoundingClientRect(), box = row.getBoundingClientRect();
    const head = document.querySelector("#header,.rbx-header")?.getBoundingClientRect();
    const top = (head && head.top <= 0 && head.bottom > 0 ? head.bottom : 0) + 8;
    const natural = r.top - off;
    const preview = el.querySelector(".avatar-back")?.getBoundingClientRect().height ?? r.height;
    // only side by side with the grid, and only when the preview itself fits on screen
    const fits = box.width > r.width * 1.6 && preview + top <= innerHeight;
    const want = fits ? Math.round(Math.max(0, Math.min(top - natural, box.bottom - r.height - natural))) : 0;
    if (want === off) return;
    off = want;
    el.style.transform = off ? `translateY(${off}px)` : "";
  };
  const later = () => { frame ||= requestAnimationFrame(update); };
  addEventListener("scroll", later, { passive: true });
  addEventListener("resize", later, { passive: true });
  later();
}

// ── search + filters over Roblox's grid ──
const facts = new Map<string, ItemFacts>(), asked = new Set<string>();
let term = "", filters: GridFilters = { ...NO_FILTERS };

function refOf(li: Element): ItemRef | null {
  const t = li.querySelector("[data-thumbnail-target-id]");
  const id = Number(t?.getAttribute("data-thumbnail-target-id")), type = (t?.getAttribute("data-thumbnail-type") ?? "").toLowerCase();
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return type === "asset" ? { itemType: "Asset", id } : type.startsWith("bundle") ? { itemType: "Bundle", id } : null;
}

/** Roblox's grid on screen (never a ROXTRA list). */
const grid = (): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>(LIST)].find((u) => !u.closest("[id^=rx-],[data-rx]") && u.getClientRects().length > 0 && u.querySelector(CARD)) ?? null;

async function fetchFacts(cards: Element[]) {
  const want: ItemRef[] = [];
  for (const li of cards) {
    const r = refOf(li);
    if (r && !asked.has(itemKey(r))) { asked.add(itemKey(r)); want.push(r); }
  }
  for (let i = 0; i < want.length; i += 120) {
    const chunk = want.slice(i, i + 120);
    try {
      const got = parseItemFacts(await rbx<unknown>("https://catalog.roblox.com/v1/catalog/items/details", {
        method: "POST", body: { items: chunk }, ttl: 300_000, retry429: false,
      }));
      for (const [k, v] of got) facts.set(k, v);
    } catch (e) {
      for (const r of want.slice(i)) asked.delete(itemKey(r)); // try again on the next change
      throw e;
    }
  }
}

function search(withFilters: boolean) {
  const input = h("input", { type: "search", placeholder: "Search these items", "aria-label": "Search these items", "data-rx": "grid-search", autocomplete: "off" }) as HTMLInputElement;
  const note = h("span", { class: "rx-gs-note", role: "status", "aria-live": "polite" });
  const bar = h("div", { class: "rx-gs", "data-rx": "grid-tools" }, input);
  let busy = false;

  const apply = async () => {
    const list = grid();
    if (!list) return;
    const cards = [...list.querySelectorAll(":scope>" + CARD)];
    const active = filtersActive(filters);
    let failed = false;
    if (active && !busy) {
      busy = true;
      note.textContent = "Checking items...";
      try { await fetchFacts(cards); } catch { failed = true; }
      busy = false;
    }
    let shown = 0;
    for (const li of cards) {
      const r = refOf(li);
      const ok = matchesSearch(li.querySelector(".item-card-name")?.textContent ?? "", term)
        && (failed || passesFilters(r ? facts.get(itemKey(r)) : undefined, filters));
      li.classList.toggle("rx-gs-hide", !ok);
      if (ok) shown++;
    }
    note.textContent = failed ? "Couldn't load item details, so filters are not applied. Try again in a moment."
      : term.trim() || active ? `${shown} of ${cards.length} loaded items. Scroll down to load more.` : "";
  };

  let typing = 0;
  input.addEventListener("input", () => { term = input.value; clearTimeout(typing); typing = window.setTimeout(() => void apply(), 120); });
  // keys typed here must not reach Roblox's own shortcuts
  bar.addEventListener("keydown", (e) => e.stopPropagation());

  if (withFilters) {
    const field = (label: string, el: HTMLInputElement | HTMLSelectElement) => { el.setAttribute("aria-label", label); return el; };
    const creator = field("Creator name", h("input", { type: "text", placeholder: "Creator", "data-rx": "grid-creator" }) as HTMLInputElement) as HTMLInputElement;
    const min = field("Lowest price", h("input", { type: "text", inputmode: "numeric", placeholder: "Min price", "data-rx": "grid-min" }) as HTMLInputElement) as HTMLInputElement;
    const max = field("Highest price", h("input", { type: "text", inputmode: "numeric", placeholder: "Max price", "data-rx": "grid-max" }) as HTMLInputElement) as HTMLInputElement;
    const sale = field("Availability", h("select", { "data-rx": "grid-sale" },
      h("option", { value: "all" }, "On and off sale"), h("option", { value: "on" }, "On sale"), h("option", { value: "off" }, "Off sale")) as HTMLSelectElement) as HTMLSelectElement;
    const limited = h("input", { type: "checkbox", "data-rx": "grid-limited" }) as HTMLInputElement;
    const run = h("button", { type: "submit" }, "Apply") as HTMLButtonElement;
    const reset = h("button", { type: "button" }, "Clear") as HTMLButtonElement;
    const toggle = h("button", { type: "button", "aria-expanded": "false", "data-rx": "grid-filters" }, "Filters") as HTMLButtonElement;
    const form = h("form", { class: "rx-gs-f", hidden: true }, creator, min, max, sale, h("label", null, limited, "Limiteds only"), run, reset) as HTMLFormElement;
    toggle.addEventListener("click", () => { form.hidden = !form.hidden; toggle.setAttribute("aria-expanded", String(!form.hidden)); });
    const read = () => {
      filters = { creator: creator.value, min: priceInput(min.value), max: priceInput(max.value), sale: sale.value as GridFilters["sale"], limited: limited.checked };
      toggle.toggleAttribute("data-rx-on", filtersActive(filters));
      void apply();
    };
    form.addEventListener("submit", (e) => { e.preventDefault(); read(); });
    reset.addEventListener("click", () => { form.reset(); read(); });
    bar.append(toggle, form);
  }
  bar.append(note);

  // Roblox swaps the list on every tab change and appends cards on scroll: put the bar back above the list and re-apply
  let last: HTMLElement | null = null, count = -1;
  const place = () => {
    const list = grid();
    if (!list) { if (!last?.isConnected || !last.getClientRects().length) bar.remove(); return; }
    if (list.previousElementSibling !== bar) list.before(bar);
    const n = list.querySelectorAll(":scope>" + CARD).length;
    if (list === last && n === count) return;
    last = list; count = n;
    if (term.trim() || filtersActive(filters)) void apply(); else note.textContent = "";
  };
  place();
  watchList((document.querySelector("#content") ?? document.body), place, 200);
  document.addEventListener("click", () => setTimeout(place, 400), { capture: true, passive: true });
}

async function main() {
  const s: Settings = await loadSettings();
  if (s["avatar.r6NoWarn"]) r6();
  if (s["avatar.stickyPreview"]) sticky();
  if (s["avatar.gridSearch"]) {
    injectStyle("rx-gridsearch", CSS);
    search(!!s["avatar.gridFilters"]);
  }
}

void main();
