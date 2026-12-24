import type { Dock } from "./api";
import { reorder } from "./flow.shared";
import { framed } from "./framed";
import { h, mount, use, windows } from "./index";

// The one place for everything that floats over the page: messages, the streamer pill, a launch notice. Three columns at the bottom, newest
// on top, never on Roblox's chat (bottom right), never on each other.
const CSS = `
.k-dk{position:fixed;inset:auto 0 0;display:grid;grid-template-columns:1fr auto 1fr;align-items:end;gap:16px;width:auto;margin:0;padding:0 16px 16px;border:0;background:none;color:inherit;overflow:visible;pointer-events:none}
.k-dk>div{display:flex;flex-direction:column;align-items:center;gap:8px;min-width:0}.k-dk>:first-child{align-items:start}.k-dk>:last-child{align-items:end}
.k-dk>div>*{pointer-events:auto;max-width:100%}`;
type Stand = { el: HTMLElement; host: HTMLElement | null; off: () => void };
let page: Stand | null = null;
const tops = new WeakMap<HTMLElement, Stand>();
/** Without the box around it on Messages and Avatar. */
const CHAT = "#chat-container,.react-chat-root";
const COLUMN = { left: 0, middle: 1, right: 2 } as const;

/** Lift the right column over the chat, whatever size it has now, and keep the middle one left of it. A window may stand on the chat bar instead of the window's edge. */
function clear(s: Stand): void {
  const chat = document.querySelector(CHAT), col = s.el.lastElementChild;
  let up = 0, from = innerWidth;
  for (const c of chat ? [chat, ...chat.children] : []) { const r = c.getBoundingClientRect(); if (r.width > 40 && r.height > 20 && r.width * r.height < innerWidth * innerHeight * 0.6 && r.bottom >= innerHeight - 72) { up = Math.max(up, innerHeight - r.top); from = Math.min(from, r.left); } }
  s.el.style.gridTemplateColumns = up ? `1fr auto minmax(${Math.min(innerWidth - from - 24, innerWidth * 0.45)}px,1fr)` : "";
  if (col instanceof HTMLElement) col.style.marginBottom = up ? `${Math.min(up, innerHeight * 0.7)}px` : "";
}

function stand(): Stand {
  use(CSS);
  const top = windows.at(-1), old = top ? tops.get(top.box) : page;
  if (old?.el.isConnected) return old;
  const el = h("div", { class: "k-dk", role: "region", "aria-label": "Messages from ROXTRA", style: framed.seen ? { paddingBottom: "56px" } : null }, // in a frame nobody sees the chat bar over it
    h("div"), h("div"), h("div")), s: Stand = { el, host: null, off: () => {} };
  if (top) {
    tops.set(top.box, s); top.box.append(el);
    // the window goes, its messages stay
    top.closing.add(() => { [...el.children].forEach((c, i) => { const left = [...c.children]; if (left.length) up().el.children[i]?.append(...left); }); });
  } else {
    s.host = h("div"); document.body.append(s.host);
    el.popover = "manual";
    mount(s.host).box.append(el);
    const chat = document.querySelector(CHAT);
    if (chat) {
      // a chat window is added when it opens, and its container has no size of its own
      const size = new ResizeObserver(() => clear(s)), all = () => { for (const c of [chat, ...chat.children]) size.observe(c); }, kids = new MutationObserver(all);
      all(); kids.observe(chat, { childList: true });
      s.off = () => { size.disconnect(); kids.disconnect(); };
    }
    page = s;
  }
  clear(s);
  return s;
}

/** Where messages go now, on top of the page. */
function up(): Stand { const s = stand(); if (s.el.popover && !s.el.matches(":popover-open")) s.el.showPopover(); return s; }

/** Nothing left on the page: take the whole thing away again. */
function tidy(): void {
  if (!page || [...page.el.children].some((c) => c.childElementCount)) return;
  page.off(); page.host?.remove(); page = null;
}

export const dock: Dock = (el, side = "middle") => {
  const col = up().el.children[COLUMN[side]] as HTMLElement;
  void reorder(col, () => col.prepend(el));
  let there = true;
  return () => {
    if (!there) return;
    there = false;
    const now = el.parentElement;
    if (now) void reorder(now, () => el.remove());
    setTimeout(tidy, 400);
  };
};
/** What stands in the same column as `el`, oldest last. */
export const beside = (el: HTMLElement): HTMLElement[] => [...(el.parentElement?.children ?? [])].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.inert);
