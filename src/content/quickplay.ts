// "Quick play": a small green Play button under the title of a game card (Home rows, Charts, Discover, search), shown only while the
// pointer is over the card or it has keyboard focus. A click opens roblox://experiences/start?placeId=<id> (start in any server) the
// way queuejoin.ts opens its join link, so the page's own protocol prompt appears. Real clicks only.
// Cost: one delegated pointerover + focusin listener per page, nothing at load, no observers. The button is added to the hovered card
// only, as one extra child of the card element (Roblox's own nodes are never moved); the card is found by the same two markups
// discover.ts knows (classic li.game-card, signed-in div#collection-carousel-item). Cards that link a place id make no request;
// a card with only a universe id resolves its root place once on first hover (cached by rbx).
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { injectStyle } from "../shared/dom";
import { rbx } from "../shared/api";

const UNIT = 'li.game-card, div[id="collection-carousel-item"]';
const BTN = "rx-qp";
// green = Roblox's own Play button colour; hidden until the card is hovered or holds focus
const CSS = `
[data-rx-qp]{position:relative}
.${BTN}{display:none;position:absolute;left:0;right:0;z-index:4;box-sizing:border-box;margin:0;padding:0;border:0;border-radius:var(--rx-r1);background:#00b06f;color:#fff;font:700 13px/1 var(--rx-font);cursor:pointer;align-items:center;justify-content:center}
.${BTN}:hover{background:#00a063}
.${BTN}:focus-visible{outline:2px solid var(--rx-text-strong,#fff);outline-offset:1px}
[data-rx-qp]:hover>.${BTN},[data-rx-qp]:focus-within>.${BTN}{display:flex}
@media (hover:none){.${BTN}{display:none!important}}
`;

let on = false;

const placeOf = (a: Element | null) => /\/games\/(\d+)|[?&]placeId=(\d+)/.exec(a?.getAttribute("href") ?? "");
const link = (card: Element) => card.querySelector('a[href*="/games/"], a[href*="placeId="]');
const universeOf = (card: Element) => /[?&]universeId=(\d+)/.exec(link(card)?.getAttribute("href") ?? "")?.[1] ?? card.querySelector("a.game-card-link[id]")?.id ?? "";

/** Open the link the way a click on a roblox:// link does (the page's own protocol prompt appears). */
function launch(url: string) {
  const a = document.createElement("a");
  a.href = url; a.hidden = true; a.rel = "noopener";
  document.body.append(a);
  a.click();
  a.remove();
}

/** Sit over the card's stats row (likes, players), never higher than the bottom of the title link. */
function place(card: HTMLElement, btn: HTMLElement) {
  const stats = card.querySelector('[data-testid="tile-footer-left"]')?.parentElement ?? card.querySelector(".game-card-info");
  const c = card.getBoundingClientRect(), l = link(card)?.getBoundingClientRect();
  const floor = l ? Math.max(0, l.bottom - c.top) : 0;
  const top = Math.max(floor, stats ? stats.getBoundingClientRect().top - c.top : c.height - 28);
  btn.style.top = top + "px";
  btn.style.height = Math.min(30, Math.max(22, c.height - top)) + "px";
}

let cur: HTMLElement | null = null; // the one button on the page

function show(e: Event) {
  const card = (e.target as Element | null)?.closest?.(UNIT) as HTMLElement | null;
  if (!on || !card || (e as PointerEvent).pointerType === "touch") return;
  if (card.contains((e as PointerEvent).relatedTarget as Node | null) && card.querySelector(`:scope>.${BTN}`)) return; // moving inside the same card
  const m = placeOf(link(card));
  const uni = universeOf(card);
  if (!m && !uni) return;
  if (cur && cur.parentElement !== card) { cur.parentElement?.removeAttribute("data-rx-qp"); cur.remove(); cur = null; } // one button on the page at a time
  let btn = card.querySelector<HTMLButtonElement>(`:scope>.${BTN}`);
  if (!btn) {
    btn = document.createElement("button");
    btn.type = "button"; btn.className = BTN; btn.textContent = "Play";
    btn.title = "Start in any server"; btn.setAttribute("aria-label", "Play");
    card.setAttribute("data-rx-qp", "");
    card.append(btn); cur = btn;
    if (!m) rbx<{ data?: { rootPlaceId?: number }[] }>(`https://games.roblox.com/v1/games?universeIds=${uni}`, { ttl: 600_000, retry429: false })
      .then((j) => { const p = j.data?.[0]?.rootPlaceId; if (p && btn) btn.dataset.place = String(p); }).catch(() => {});
  }
  if (m) btn.dataset.place = m[1] ?? m[2];
  place(card, btn);
}

document.addEventListener("pointerover", show, { passive: true });
document.addEventListener("focusin", show, { passive: true });
document.addEventListener("click", (e) => {
  const btn = (e.target as Element | null)?.closest?.<HTMLElement>(`.${BTN}`);
  if (!btn) return;
  e.preventDefault(); e.stopPropagation(); // never also the card link
  const id = btn.dataset.place;
  if (e.isTrusted && on && id && /^\d+$/.test(id)) launch(`roblox://experiences/start?placeId=${id}`);
}, true);

const apply = (s: Record<string, unknown>) => {
  on = !!s["discover.quickPlay"];
  if (on) injectStyle("roxtra-quickplay", CSS);
  else document.querySelectorAll(`.${BTN}`).forEach((b) => b.remove()), cur = null; // turned off while the page is open
};
void loadSettings().then(apply);
watchSettings(apply);
