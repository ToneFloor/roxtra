// Pinned friends in a row of their own above the others. Small tiles of ours, each one link to the profile. Roblox's tiles of these friends step aside.
import { h, type Feature, type Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { enter, iconButton, mask, mount, pageCss, tip } from "../../../ui";
import { avatar, reorder } from "../../../ui/flow.shared";
import { iPin } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { fullName, headshot, onPresence, people, presences, type Person } from "../data/api.shared";
import { statusLine, type Presence } from "../data/presence";
import { onSaved, readPins, setPin, whyNot } from "../data/store.shared";
import { LINK, linkId, ROW, TILE, wrapOf } from "./dom";

export const feature: Feature = { on: { all: ["home.pins", "home.pinnedRow"] }, pages: ["home"], when: "dom" }; // it pushes the page: ready before Roblox draws it

const CSS = `.head{margin:0 0 8px;font-weight:600}.row{display:flex;gap:8px;overflow-x:auto;padding:4px;scrollbar-width:thin}
.one{position:relative;flex:none;width:92px;text-align:center}.one>a{display:grid;justify-items:center;gap:2px;padding:4px 0;border-radius:var(--rx-r2);color:inherit;text-decoration:none}
.one b,.one .small{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* the round pin of the row below (row.feature.ts) */
.pin.k-btn{position:absolute;top:0;right:0;width:24px;height:24px;border-radius:50%;background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-1),0 0 0 1px var(--rx-line);opacity:0;transition:opacity var(--rx-dur-1) var(--rx-ease)}.one:is(:hover,:focus-within)>.pin.k-btn{opacity:1}@media (hover:none){.pin.k-btn{opacity:1}}`;

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  pageCss("[data-rx-pinned]{display:none!important}");
  let pins = await readPins(me).catch(() => [] as number[]), waiting = true;
  onSaved(ctx, me, { pins(p) { pins = p; soon(); } });
  if (!await ctx.find(`${ROW} ${TILE}`)) return; // from here to draw() nothing waits: our row stands there in the frame Roblox adds its own
  const host = h("section", { id: "rx-pinrow", "aria-label": "Pinned friends", hidden: true });
  ctx.place(host, { at: () => document.querySelector(`${ROW} .friends-carousel-container`) ?? document.querySelector(ROW)?.lastElementChild ?? null, where: "before" });
  const root = mount(host, { signal: ctx.signal, css: CSS }), row = h("div", { class: "row", role: "list" }), made = new Map<number, HTMLElement>(), naming = new Map<number, (p?: Person) => void>(), wraps = new Map<Element, { id: number; wrap: HTMLElement }>();
  root.box.append(h("div", { class: "head muted small", "aria-hidden": "true" }, "Pinned"), row);

  const build = (id: number): HTMLElement => {
    const face = h("span"), name = mask(h("b", null, "\u00a0"), "friends"), line = mask(h("span", { class: "small muted" }, "\u00a0"), "friends"), link = h("a", { href: `/users/${id}/profile` }, mask(face, "friends"), name, line);
    const off = iconButton({ icon: iPin, label: "Unpin", size: "s", pressed: true, onPress: () => { off.set({ pressed: false }); setPin(me, id, false).catch((e) => { off.set({ pressed: true }); toast({ text: whyNot(e), kind: "bad" }); }); } });
    off.el.classList.add("pin");
    face.append(avatar({ name: "", size: 72 }));
    const pic = headshot(ctx, id);
    naming.set(id, (p) => {
      const said = name.textContent = p?.displayName || p?.name || `User ${id}`; tip(link, "friends", fullName(p, id));
      void pic.then((src) => { if (name.textContent === said) face.replaceChildren(avatar({ name: said, src, size: 72 })); });
    });
    return h("div", { class: "one", role: "listitem", "data-rx-uid": id }, link, off.el);
  };
  const names = (ids: number[]) => ctx.again(async () => {
    let who: ReadonlyMap<number, Person> | null = null;
    try { who = await people(ctx, ids); } finally { if (!ctx.signal.aborted) for (const id of ids) naming.get(id)?.(who?.get(id)); }
  });
  const doing = new Map<number, Presence>(), say = () => {
    for (const [id, p] of doing) { const line = made.get(id)?.querySelector<HTMLElement>("a>.small"), { text } = statusLine(p, Date.now()); if (line && line.textContent !== text) { line.textContent = text; tip(line, "friends", text); } }
  };
  let turn = 0;
  /** Of those we know nothing about: the shared answer can be older than what a badge told us since. `all`: the others too. */
  const status = (all = false, my = ++turn) => ctx.again(async () => { if (my !== turn) return; for (const [id, p] of await presences(ctx, [...made.keys()].filter((id) => all || !doing.has(id)))) doing.set(id, p); say(); if ([...made.keys()].some((id) => !doing.has(id))) throw new Error("Not everybody got an answer"); }); // of everybody: only the last one goes on asking
  onPresence(ctx, (now) => { for (const [id, p] of now) if (made.has(id)) doing.set(id, p); say(); }); // the row below asks again when a badge of Roblox changes
  ctx.back(5_000, () => {
    say(); // "Last online 5m ago" has moved on
    if (!ctx.get("home.status") && made.size) void status(true); // then the row below asks nothing
  });
  const draw = () => {
    waiting = false;
    if (ctx.signal.aborted) return;
    const here = new Set([...wraps.values()].map((w) => w.id)), show = pins.filter((p) => here.has(p)); // only people who are still in Roblox's row
    for (const { id, wrap } of wraps.values()) wrap.toggleAttribute("data-rx-pinned", show.includes(id));
    if (host.hidden && show.length) { host.hidden = false; void enter(host, { from: "fade" }); }
    const fresh = show.filter((id) => !made.has(id));
    void reorder(row, () => {
      for (const [id, el] of made) if (!show.includes(id)) { el.remove(); made.delete(id); naming.delete(id); doing.delete(id); }
      for (const id of fresh) made.set(id, build(id));
      show.forEach((id, i) => { const el = made.get(id)!; if (row.children[i] !== el) row.insertBefore(el, row.children[i] ?? null); });
    });
    if (!show.length) host.hidden = true;
    if (fresh.length) { void names(fresh); void status(); }
  };
  function soon(): void { if (!waiting) { waiting = true; queueMicrotask(draw); } }
  waiting = false;
  ctx.each(LINK, (a) => {
    const tile = a.closest(TILE), wrap = tile && wrapOf(tile), id = linkId(a);
    if (!wrap || !id) return;
    wraps.set(a, { id, wrap }); soon();
    return () => { wraps.delete(a); wrap.removeAttribute("data-rx-pinned"); soon(); };
  }, { attrs: ["href"] });
};
