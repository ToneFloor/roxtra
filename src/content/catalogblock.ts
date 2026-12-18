// Block list on the Catalog (/catalog, /catalog?...): hides item cards whose name has a blocked keyword or whose creator is blocked.
// The rules are the ones kept by discover.hide (shared/discover.ts, key roxtra.hiddenGames, per Roblox account), managed in the Block list window.
// Keywords are checked against the card's own name (no request). Creators need one batched catalog details request per 120 new cards,
// made only while creator rules exist. Hiding is a CSS attribute on Roblox's card: nothing is removed or moved.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { inPage } from "../shared/inpage";
import { rbx } from "../shared/api";
import { cardItem } from "../shared/itemextras";
import { myKey } from "../shared/userData";
import * as D from "../shared/discover";
import { ensureStyle, loadHidden, openBlockList } from "../shared/discoverUi";

const CARD = ".catalog-item-container";
const CSS = `
${CARD}[data-rx-block="1"]{display:none!important}
#rx-bl-pill.rx-inpage{margin-left:auto!important}
#rx-bl-pill.rx-docked{background:var(--rx-surface-1)!important;box-shadow:var(--rx-shadow-2)!important}
`;

let rules: D.BlockRules = { keywords: [], creators: [] };
const makers = new Map<string, D.Maker>();
let pill: HTMLElement | null = null;
let timer = 0;

const refOf = (card: HTMLElement) => cardItem(card.querySelector('a[href*="/catalog/"], a[href*="/bundles/"]')?.getAttribute("href"));
const nameOf = (card: HTMLElement): string => {
  const n = card.querySelector<HTMLElement>(".item-card-name");
  return n?.getAttribute("title") || n?.textContent?.trim() || "";
};

function apply() {
  let blocked = 0;
  for (const card of document.querySelectorAll<HTMLElement>(CARD)) {
    const ref = rules.creators.length ? refOf(card) : null;
    const hit = D.hasRules(rules) && !!D.blockReason(rules, { name: nameOf(card), creator: ref ? makers.get(`${ref.type}:${ref.id}`) ?? null : null });
    if (hit) { card.dataset.rxBlock = "1"; blocked++; } else delete card.dataset.rxBlock;
  }
  if (pill) { pill.textContent = `Block list (${rules.keywords.length + rules.creators.length})`; pill.title = blocked ? `${blocked} item${blocked === 1 ? "" : "s"} hidden on this page` : "Hide items by creator or keyword"; }
}

async function scan() {
  timer = 0;
  if (rules.creators.length) {
    const need = [...document.querySelectorAll<HTMLElement>(CARD)].map(refOf).filter((r): r is NonNullable<ReturnType<typeof refOf>> => !!r && !makers.has(`${r.type}:${r.id}`));
    for (let i = 0; i < need.length; i += 120) {
      const r = await rbx<unknown>("https://catalog.roblox.com/v1/catalog/items/details", {
        method: "POST", body: { items: need.slice(i, i + 120).map((x) => ({ itemType: x.type, id: x.id })) }, ttl: 300_000, retry429: false }).catch(() => null);
      for (const [k, v] of D.catalogMakers(r)) makers.set(k, v);
    }
  }
  apply();
}
const schedule = () => { timer ||= window.setTimeout(() => void scan(), 300); };

loadSettings().then(async (s) => {
  if (!s["discover.hide"]) return;
  const key = await myKey(D.HIDDEN_KEY);
  if (!key) return; // logged out: the block list belongs to an account
  const first = await waitFor<HTMLElement>(CARD, 25000);
  if (!first) return;
  ensureStyle();
  injectStyle("rx-catalog-block", CSS);
  const set = (st: D.HiddenState) => { rules = { keywords: st.keywords, creators: st.creators }; schedule(); };
  rules = await loadHidden();
  pill = h("button", { id: "rx-bl-pill", class: "rx-pagebtn", type: "button", onclick: () => void openBlockList(set) }, "Block list");
  // at the end of Roblox's own filter row (live-selectors.md "/catalog toolbar"); floats clear of the chat only when the row is missing
  void inPage(pill, { at: ".catalog-search-options-filters", where: "beforeend", side: "left" });
  // more cards arrive while scrolling: one observer on the results list only, debounced
  const list = first.closest<HTMLElement>("#results, .results-container, .catalog-results") ?? first.parentElement;
  if (list) new MutationObserver(() => {
    if (D.hasRules(rules)) schedule();
  }).observe(list, { childList: true, subtree: true, attributeFilter: ["href", "title"] });
  chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && c[key]) set(D.normalizeHidden(c[key].newValue)); });
  void scan();
});
