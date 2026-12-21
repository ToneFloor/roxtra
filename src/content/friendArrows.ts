// App-style friends row on Home (home.friendsArrows, OFF): one scrolling line of Roblox's own tiles with arrow buttons, like the app.
// Nothing is requested. Lazy content/friendarrows.js, imported by pages/home.ts.
// Adapted from RoValra (GPL-3.0) src/content/features/home/friendsCarouselRedesign.js@4c2206d
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";

const CAROUSEL = "#HomeContainer .react-friends-carousel-container";
const LIST = '[class*="friends-carousel-list-container"]';
const CSS = `.rx-fa{position:relative}
.rx-fa .rx-fa-list{display:flex!important;flex-wrap:nowrap!important;overflow-x:auto!important;overflow-y:hidden;scroll-behavior:smooth;scrollbar-width:none}
.rx-fa .rx-fa-list::-webkit-scrollbar{display:none}.rx-fa .rx-fa-list>*{flex:0 0 auto}
.rx-fa-btn{position:absolute;top:27px;z-index:2;width:36px;height:36px;padding:0;border:1px solid var(--rx-line-strong);border-radius:50%;background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-2);font:600 20px/1 var(--rx-font);cursor:pointer;opacity:0;transition:opacity var(--rx-dur-1) var(--rx-ease)}
.rx-fa:hover>.rx-fa-btn:not(:disabled),.rx-fa-btn:focus-visible{opacity:1}.rx-fa-btn:disabled{pointer-events:none}
.rx-fa-prev{left:0}.rx-fa-next{right:0}`;
let on = false, mo: MutationObserver | null = null;

function remove(): void {
  mo?.disconnect(); mo = null;
  document.querySelectorAll(".rx-fa-btn").forEach((n) => n.remove());
  document.querySelectorAll(".rx-fa,.rx-fa-list").forEach((n) => n.classList.remove("rx-fa", "rx-fa-list"));
}
function decorate(box: HTMLElement): void {
  const list = box.querySelector<HTMLElement>(LIST), wrap = list?.parentElement;
  if (!list || !wrap || list.classList.contains("rx-fa-list")) return;
  wrap.querySelectorAll(":scope>.rx-fa-btn").forEach((n) => n.remove());
  wrap.classList.add("rx-fa"); list.classList.add("rx-fa-list");
  const btn = (cls: string, label: string, dir: number, mark: string) => h("button", { type: "button", class: `rx-fa-btn ${cls}`, "aria-label": label,
    onclick: () => list.scrollBy({ left: dir * Math.round(list.clientWidth * 0.8) }) }, mark);
  const prev = btn("rx-fa-prev", "Earlier friends", -1, "‹"), next = btn("rx-fa-next", "More friends", 1, "›");
  const update = () => { prev.disabled = list.scrollLeft <= 4; next.disabled = list.scrollLeft >= list.scrollWidth - list.clientWidth - 4; };
  list.addEventListener("scroll", update, { passive: true });
  wrap.addEventListener("pointerenter", update);
  wrap.append(prev, next);
  update();
}
async function apply(s: Settings): Promise<void> {
  const want = s["home.friendsArrows"] === true && s["home.rows"] === "1";
  if (want === on) return;
  on = want;
  if (!want) return remove();
  const box = await waitFor<HTMLElement>(CAROUSEL, 20_000);
  if (!box || !on || mo) return;
  injectStyle("rx-fa-style", CSS);
  let t = 0;
  mo = new MutationObserver(() => { clearTimeout(t); t = window.setTimeout(() => decorate(box), 200); });
  mo.observe(box, { childList: true, subtree: true });
  decorate(box);
}
void loadSettings().then(apply);
watchSettings((s) => void apply(s));
