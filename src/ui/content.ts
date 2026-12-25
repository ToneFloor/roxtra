import { AGAIN, passes } from "../core/again";
import type { Avatar, Badge, Card, Child, Chip, Disclosure, EmptyState, Failed, NoMatch, PageRow, Shelf, Skeleton, TileButton, WaitText } from "./api";
import { iClose, iDown } from "./icons";
import { add, attr, button, enter, exit, h, icon, iconButton, isStill, pageCss, real, uid, use } from "./index";
import { collapse } from "./motion/layout";
import { rollingNumber } from "./motion/number";

const CARD = `
.k-cd{position:relative;isolation:isolate;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line);transition:translate var(--rx-dur-2) var(--rx-ease),scale var(--rx-dur-1) var(--rx-ease)}
.k-cd>.k-hit{position:absolute;inset:0;z-index:0;width:100%;height:100%;padding:0;border:0;border-radius:inherit;background:none;cursor:pointer;opacity:1}
.k-cd>.k-hit~*{position:relative;pointer-events:none}.k-cd>.k-hit~* :is(button,a,input,label,[tabindex]){pointer-events:auto}
.k-cd:has(>.k-hit)::after{content:"";position:absolute;inset:0;z-index:-1;border-radius:inherit;box-shadow:0 6px 20px rgba(0,0,0,.18);opacity:0;transition:opacity var(--rx-dur-2) var(--rx-ease);pointer-events:none}
@media (hover:hover){.k-cd:has(>.k-hit:hover){translate:0 -2px}.k-cd:has(>.k-hit:hover)::after{opacity:1}}
.k-cd:has(>.k-hit:active){scale:.99}`;

export const card: Card = (o) => {
  use(CARD);
  const el = h("article", { class: "k-cd" });
  if (o.label !== undefined) {
    const b = button({ label: o.label, href: o.href, kind: "quiet", onPress: o.onPress }).el;
    b.className = "k-hit"; attr(b, "aria-label", o.label); b.replaceChildren(); // the card itself is what you see
    el.append(b);
  }
  add(el, o.body);
  return el;
};

export const disclosure: Disclosure = (o) => {
  use(`.k-ds>button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:48px;padding:0;border:0;background:none;color:var(--rx-text-strong);font-weight:600;text-align:start;cursor:pointer}
.k-ds>button>.k-ic{color:var(--rx-text-muted);transition:rotate var(--rx-dur-3) var(--rx-ease)}.k-ds>button[aria-expanded=true]>.k-ic{rotate:180deg}
.k-ds>div>div{padding-bottom:16px}`);
  let open = o.open ?? false, drawn = false;
  const inner = h("div"), box = h("div", { id: uid(), hidden: !open }, inner), head = h("button", { type: "button", "aria-controls": box.id }, h("span", null, o.label), icon(iDown));
  const draw = () => { attr(head, "aria-expanded", String(open)); if (open && !drawn) { drawn = true; add(inner, typeof o.body === "function" ? (o.body as () => Child)() : o.body); } };
  const set = (on: boolean) => { if (on === open) return; open = on; draw(); void collapse(box, open); };
  head.addEventListener("click", (e) => { if (!real(e)) return; set(!open); o.onToggle?.(open); });
  draw();
  return { el: h("div", { class: "k-ds" }, head, box), set(p) { if (p.open !== undefined) set(p.open); } };
};

export const skeleton: Skeleton = (shape, o = {}) => {
  // still blocks, not a shimmer: they fade in a moment late, so a fast answer never flashes them
  use(`.k-sk{display:grid;gap:8px;animation:rx-fade var(--rx-dur-2) var(--rx-dur-1) backwards}.k-sk>i{display:block;height:14px;border-radius:var(--rx-r1);background:var(--rx-surface-3)}.k-sk.k-box>i{border-radius:var(--rx-r3)}.k-sk.k-circle>i{border-radius:50%}`);
  const n = o.count ?? 1, el = h("div", { class: `k-sk k-${shape}`, "aria-hidden": "true" });
  for (let i = 0; i < n; i++) {
    const b = h("i"), w = o.width ?? (shape === "circle" ? 40 : shape === "text" && n > 1 && i === n - 1 ? "60%" : "100%");
    b.style.width = typeof w === "number" ? `${w}px` : w;
    const tall = o.height ?? (shape === "circle" ? (typeof w === "number" ? w : 40) : shape === "box" ? 96 : 0);
    if (tall) b.style.height = `${tall}px`;
    el.append(b);
  }
  return el;
};

export const emptyState: EmptyState = (o) => {
  use(`.k-em{display:grid;justify-items:center;gap:4px;padding:40px 16px;text-align:center}.k-em>.k-ic{margin-bottom:8px;color:var(--rx-text-muted)}.k-em>p{max-width:44ch;color:var(--rx-text-muted)}.k-em>.k-btn{margin-top:12px}`);
  return h("div", { class: "k-em" }, o.icon ? icon(o.icon, 32) : null, h("h3", null, o.title), o.text ? h("p", null, o.text) : null, o.action);
};

export const noMatch: NoMatch = (clear) => emptyState({ title: "Nothing matches", text: clear ? "Your filters hide everything here." : "Try another word.", ...(clear ? { action: button({ label: "Clear filters", size: "s", onPress: clear }).el } : {}) });

/** Roblox asks to wait: how long. Else nothing. */
export const waitText: WaitText = (e) => {
  const s = (e as { status?: unknown; retryAfter?: unknown } | null) ?? {};
  return s.status === 429 ? (typeof s.retryAfter === "number" ? ` Roblox is limiting requests. Try again in ${Math.ceil(s.retryAfter)} second${s.retryAfter > 1 ? "s" : ""}.` : " Roblox is limiting requests. Try again in a moment.") : "";
};
const tries = new Map<string, { n: number; at: number }>(); // how often each message pressed its own button lately
export const failed: Failed = (what, e, retry) => {
  use(".k-fa{display:grid;gap:var(--rx-s3);justify-items:start}");
  let pressed = false;
  const el = h("div", { class: "k-fa", role: "alert" }, h("p", null, /limiting requests/.test(what) ? what : what + waitText(e)), button({ label: "Try again", onPress: () => { pressed = true; tries.delete(what); retry(); } }).el);
  const old = tries.get(what), n = old && Date.now() - old.at < 150_000 ? old.n : 0, ms = e && passes(e) ? AGAIN[n] : 0; // later than that it is another failure
  const go = (): void => {
    if (pressed || !el.isConnected || !el.checkVisibility()) return; // the user was faster, or left
    if (document.hidden) { document.addEventListener("visibilitychange", go, { once: true }); return; }
    tries.set(what, { n: n + 1, at: Date.now() }); retry();
  };
  if (ms) setTimeout(go, Math.max(ms, (Number((e as { retryAfter?: unknown }).retryAfter) || 0) * 1000));
  return el;
};

export const badge: Badge = (text, o = {}) => {
  use(`.k-bg{display:inline-flex;align-items:center;gap:5px;height:20px;padding:0 7px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text);font-size:12px;line-height:1;font-weight:600;white-space:nowrap;vertical-align:middle}
.k-bg.k-good{color:var(--rx-pos);background:var(--rx-pos-soft)}.k-bg.k-warn{color:var(--rx-warn);background:var(--rx-warn-soft)}.k-bg.k-bad{color:var(--rx-neg);background:var(--rx-neg-soft)}
.k-bg.k-own{color:var(--rx-text-strong);background:color-mix(in srgb,var(--c) 18%,var(--rx-surface-1))}.k-bg.k-own>.k-dot{background:var(--c)}
.k-bg>.k-dot{width:6px;height:6px;border-radius:50%;background:currentColor}`);
  const el = h("span", { class: `k-bg k-${o.color ? "own" : o.tone ?? "neutral"}` }, o.dot || o.color ? h("span", { class: "k-dot" }) : null, o.icon ? icon(o.icon, 14) : null, text);
  if (o.color) el.style.setProperty("--c", o.color);
  return el;
};

export const avatar: Avatar = (o) => {
  use(`.k-av{position:relative;display:inline-grid;place-items:center;flex:none;border-radius:50%;overflow:hidden;background:var(--rx-surface-3);color:var(--rx-text-muted);font-weight:600}.k-av>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity var(--rx-dur-2) var(--rx-ease)}.k-av>img[data-in]{opacity:1}`);
  const size = o.size ?? 40, el = h("span", { class: "k-av", "aria-hidden": "true", style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px` }, [...o.name.trim()][0]?.toUpperCase() ?? "?");
  if (o.src) {
    const img = h("img", { alt: "", decoding: "async", loading: "lazy", referrerpolicy: "no-referrer" });
    img.onload = () => attr(img, "data-in", true);
    img.onerror = () => img.remove();
    img.src = o.src;
    el.append(img);
  }
  return el;
};

export const chip: Chip = (o) => {
  use(`.k-ch{display:inline-flex;align-items:center;height:32px;border-radius:var(--rx-pill);background:var(--rx-hover);box-shadow:inset 0 0 0 1px var(--rx-line)}
.k-ch>.k-btn{height:32px;border-radius:inherit;font-size:13px;gap:6px}.k-ch>.k-btn.k-btn[aria-pressed=true]{background:var(--rx-accent,var(--rx-text-strong));color:var(--rx-accent-on,var(--rx-surface-0));box-shadow:none}
.k-ch>.k-tx{padding-left:12px;font-size:13px;font-weight:600;color:var(--rx-text-strong)}.k-ch>.k-btn.k-sq{width:32px}`);
  const n = o.count === undefined ? null : rollingNumber(o.count);
  const b = o.onPress ? button({ label: o.label, kind: "quiet", size: "s", pressed: o.pressed ?? null, onPress: () => o.onPress?.() }) : null, text = h("span", { class: "k-tx" }, o.label);
  (b?.el ?? text).append(...(n ? [" ", n.el] : []));
  const gone = o.onRemove ? iconButton({ icon: iClose, label: `Remove ${o.label}`, size: "s", onPress: () => o.onRemove?.() }).el : null;
  return { el: h("span", { class: "k-ch" }, b?.el ?? text, gone), set(p) { if (p.label !== undefined && !b) text.firstChild!.textContent = p.label; b?.set({ ...(p.label === undefined ? {} : { label: p.label }), ...(p.pressed === undefined ? {} : { pressed: p.pressed }) }); if (p.count !== undefined) n?.set({ value: p.count }); } };
};

// In Roblox's own DOM, so its styles reach this one: every rule is under our class and marked important.
export const tileButton: TileButton = (o) => {
  pageCss(`.rx-tile{all:unset!important;box-sizing:border-box!important;display:inline-grid!important;place-items:center!important;width:32px!important;height:32px!important;border-radius:50%!important;background:var(--rx-surface-2)!important;color:var(--rx-text-strong)!important;box-shadow:var(--rx-shadow-1),0 0 0 1px var(--rx-line)!important;cursor:pointer!important;transition:scale var(--rx-dur-1) var(--rx-ease),opacity var(--rx-dur-1) var(--rx-ease)!important}
@media (hover:hover){.rx-tile:hover{scale:1.08!important}}.rx-tile:active{scale:.94!important}.rx-tile:focus-visible{outline:2px solid var(--rx-focus)!important;outline-offset:2px!important}.rx-tile:disabled{opacity:.45!important;cursor:default!important}
.rx-tile>.k-ic{display:block!important;fill:none;stroke:currentColor!important;stroke-width:2!important;stroke-linecap:round;stroke-linejoin:round}.rx-tile[aria-pressed=true]>.k-ic{fill:currentColor!important}`);
  const el = h("button", { type: "button", class: "rx-tile" });
  const set = (p: Partial<{ icon: string; label: string; pressed: boolean; disabled: boolean }>) => {
    if (p.icon !== undefined) el.replaceChildren(icon(p.icon, 18));
    if (p.label !== undefined) { attr(el, "aria-label", p.label); attr(el, "title", p.label); }
    if (p.pressed !== undefined) attr(el, "aria-pressed", String(p.pressed));
    if (p.disabled !== undefined) el.disabled = p.disabled;
  };
  set(o);
  // the tile around it is one of Roblox's links: a press on the button must not open it
  el.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); if (real(e)) o.onPress(e); });
  return { el, set };
};

/** The size of a card in a `pageRow`: `--n` of them and the gaps between them are the whole row. `gap` in px. */
export const paged = (gap: number): string => `flex:0 0 calc((100% - (var(--n,6) - 1)*${gap}px)/var(--n,6));min-width:0;scroll-snap-align:start`;
export const pageRow: PageRow = (row, { width, gap, arrow, end, ahead = 2, signal }) => {
  let goal = 0, until = 0; // where the last press goes, and how long it may take to get there
  const page = (way: number) => {
    const now = performance.now(), from = now < until ? goal : row.scrollLeft;
    goal = Math.max(0, Math.min(row.scrollWidth - row.clientWidth, from + way * (row.clientWidth + gap))); until = now + 1000;
    row.scrollTo({ left: goal, behavior: isStill() ? "instant" : "smooth" });
  };
  const back = arrow(-1, () => page(-1)), next = arrow(1, () => page(1));
  back.hidden = next.hidden = true;
  const look = () => {
    const { scrollLeft: x, clientWidth: w, scrollWidth: all } = row;
    if (!w) return;
    for (const [b, on] of [[back, x > 6], [next, x < all - w - 6]] as const) if (on !== (!b.hidden && !b.inert)) void (on ? enter(b, { from: "fade" }) : exit(b, { to: "fade", remove: false })); // inert: already on its way out
    if (x + w * ahead > all) end?.();
  };
  row.addEventListener("scroll", look, { passive: true, signal });
  for (const by of ["wheel", "pointerdown", "keydown"]) row.addEventListener(by, () => { until = 0; }, { passive: true, signal }); // moved by hand: the next press counts from there
  row.addEventListener("click", (e) => { if (e.detail > 1) e.preventDefault(); }, { capture: true, signal }); // one quick press too many, as the arrow goes: not a click on the card under it
  const size = new ResizeObserver(() => { if (row.clientWidth) row.style.setProperty("--n", String(Math.max(1, Math.round((row.clientWidth + gap) / (width + gap))))); look(); });
  size.observe(row); signal?.addEventListener("abort", () => size.disconnect());
  return { back, next, look, first() { until = 0; row.scrollTo({ left: 0, behavior: "instant" }); look(); } };
};

export const shelf: Shelf = ({ label, items, gap = 12, width = 152 }) => {
  use(`.k-sh{position:relative}.k-sh>div{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:2px 0}
.k-sh>.k-btn{position:absolute;top:50%;margin-top:-20px;border-radius:50%;background:var(--rx-surface-2)!important;box-shadow:var(--rx-shadow-2);z-index:1}`);
  const row = h("div", { role: "group", "aria-label": label, style: `gap:${gap}px` }, ...items);
  for (const el of items) el.style.cssText += paged(gap);
  const { back, next } = pageRow(row, { width, gap, arrow: (way, press) => { const b = iconButton({ icon: way > 0 ? "M10 7l5 5-5 5" : "M14 7l-5 5 5 5", label: way > 0 ? "Next" : "Back", onPress: press }).el; b.style.cssText = way > 0 ? "right:-12px" : "left:-12px"; return b; } });
  return h("div", { class: "k-sh" }, back, row, next);
};
