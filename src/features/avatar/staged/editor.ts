// Puts the staged editor into Roblox's page: the model in Roblox's picture box, tools under "Redraw", the accessory card and recent items above
// the grid. Roblox's tabs, sliders and grid stay. false when a box is missing or Roblox says no, an error when it gave no answer: then nothing was touched.
import { h, type Ctx } from "../../../core";
import { passes } from "../../../core/again";
import { forgetPictures } from "../../../core/lookups";
import { mount } from "../../../ui";
import { change, getRules, onWorn, viewer, wornNow, type Look, type Rules } from "../api/avatar.shared";
import { findItems } from "../api/items.shared";
import { reporter } from "../classic/advancedPanel.shared";
import { assetOf, ITEMS, onTouched, redraw, staged } from "../classic/page.shared";
import { tabIcon } from "../look/recent";
import { VIEW_CSS } from "../view.shared";
import { makeAdjust } from "./adjust";
import { keys, makeBar } from "./bar";
import { makeModel, MODEL_CSS, type Tool } from "./model";
import { makeRecent } from "./recent";
import { makeStage, type Stage } from "./state";
import { TAB_CSS } from "./tabicons";
import { makeWearing } from "./wearing";

const CSS = `${VIEW_CSS}${MODEL_CSS}
.grow{flex:1}.bar,.ends{gap:var(--rx-s1)}.ends{display:flex;align-items:center;margin-inline-start:auto;white-space:nowrap}.side{display:grid;gap:var(--rx-s3);margin:var(--rx-s3) 0}.say:empty{display:none}
h4{margin:var(--rx-s3) 0 var(--rx-s1)}.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:var(--rx-s2)}
.worn{position:relative;display:grid;gap:2px;align-content:start;min-width:0;padding:var(--rx-s1);border-radius:var(--rx-r2)}.worn.on{box-shadow:inset 0 0 0 2px var(--rx-emph)}
.worn .name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px}.worn .acts{position:absolute;inset:var(--rx-s1) var(--rx-s1) auto auto;display:flex;background:var(--rx-surface-1);border-radius:var(--rx-r2)}
.press{border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}.press:hover{background:var(--rx-hover)}.press:focus-visible{outline:2px solid var(--rx-emph)}
.what{flex:1;min-width:0}.what>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.thumb{width:48px}.line{min-height:40px;border-top:1px solid var(--rx-line)}
.above{margin:0;padding:var(--rx-s3) 0}.recent{height:240px;overflow:hidden auto;scrollbar-width:thin}.recent .tiles{grid-auto-rows:116px}.recent .pic{aspect-ratio:auto;height:86px}.recent .press{outline-offset:-2px}
.grip{border:0;background:none;color:inherit;cursor:grab;padding:var(--rx-s1);touch-action:none}.pair{display:grid;grid-template-columns:minmax(0,1fr) 76px;gap:var(--rx-s2);align-items:end}`;
const PAGE = `[data-rx-aved-hide]{display:none!important}
li.item-card[data-rx-staged] :is(.item-card-equipped,.icon-check-selection,[class*=checkmark],[class*=check-selection],[class*=selected-icon]){display:none!important}
li.item-card:is([data-rx-staged="1"],[data-rx-staged=wait]){outline:2px solid var(--rx-emph);outline-offset:-2px;border-radius:var(--rx-r2)}li.item-card[data-rx-staged=wait]{outline-style:dashed}`;

type Boxes = { thumb: HTMLElement; line: HTMLElement; grid: HTMLElement; hide: HTMLElement[]; height: number };
function boxes(): Boxes | null {
  const left = document.querySelector<HTMLElement>(".left-wrapper"), right = document.querySelector<HTMLElement>(".right-wrapper"), thumb = left?.querySelector<HTMLElement>(".avatar-thumbnail"), pic = thumb?.querySelector<HTMLElement>(".thumbnail-holder"), line = left?.querySelector<HTMLElement>(".redraw-avatar"), grid = document.querySelector<HTMLElement>(ITEMS);
  if (!left || !right || !thumb || !pic || !line || !grid || left.contains(right) || right.contains(left) || thumb.contains(line) || !right.querySelector("ul#horizontal-tabs")) return null;
  const all = (n: Iterable<Element>) => [...n].filter((c): c is HTMLElement => c instanceof HTMLElement), back = thumb.parentElement;
  // Roblox's picture and its 2D/3D switch, nothing else
  return { thumb, line, grid, height: pic.getBoundingClientRect().height, hide: [...all(thumb.children), ...(back && back !== left && !back.contains(line) ? all(back.children).filter((c) => c !== thumb && c.matches("button, .foundation-web-button")) : [])] };
}

export async function open(ctx: Ctx): Promise<boolean> {
  const line = await ctx.find(".left-wrapper .redraw-avatar"); // without a limit: a busy computer draws Roblox's editor half a minute late
  if (!line) return false;
  if (ctx.get("avatar.studio")) await new Promise<void>((shown) => ctx.near(line, shown)); // while the full editor hides Roblox's, the picture has no height to measure
  let b = boxes();
  for (let i = 0; !b && i < 120 && !ctx.signal.aborted; i++) { await new Promise((r) => setTimeout(r, 500)); b = boxes(); }
  const me = viewer(), room = ctx.slot;
  if (!b || !me || !room) return false;
  let look: Look, rules: Rules;
  try { [look, rules] = await Promise.all([wornNow(ctx), getRules(ctx)]); } catch (e) { if (passes(e)) throw e; return false; } // a lost answer: the core starts this again
  if (ctx.signal.aborted) return false;

  const { el: status, say } = reporter(ctx), tool: Tool = { mode: "move", snap: false };
  const s = makeStage(look, rules, { say, change: (edit) => { turn++; return change(ctx, me, edit, { label: "Save avatar" }); }, // turn: a read from before it is old
    saved: () => { redraw(); ctx.after(3000, () => { forgetPictures("users/avatar"); m.renew(); }); } }); // by then Roblox draws the new one
  staged.dirty = () => s.dirty(); ctx.undo(() => { staged.dirty = null; });
  const host = (id: string) => { const el = h("div", { id }), root = mount(el, { signal: ctx.signal, closed: true, css: CSS }); ctx.undo(() => el.remove()); return { el, box: root.box }; };
  const view = host("rx-aved-view"), left = host("rx-aved-left"), right = host("rx-aved-right"), m = makeModel(ctx, s, tool);
  /** Comes and goes with its setting while the editor stays open: what you changed and not yet saved is kept. */
  const optional = (id: "aved.wear" | "aved.recent", make: (ctx: Ctx, s: Stage) => HTMLElement) => { const el = h("div"), sync = () => { el.hidden = !ctx.get(id); if (!el.hidden && !el.firstChild) el.append(make(ctx, s)); }; ctx.watch([id], sync); sync(); return el; };
  if (b.height >= 160) m.el.style.height = `${Math.round(Math.min(b.height, 560))}px`;
  view.box.append(m.el);
  left.box.append(h("div", { class: "side" }, makeBar(ctx, s, m, say), status, optional("aved.wear", makeWearing)));
  right.box.append(h("div", { class: "side above" }, makeAdjust(ctx, s, m, tool), optional("aved.recent", makeRecent)));
  ctx.style(PAGE);
  ctx.place(view.el, { at: ".left-wrapper .avatar-thumbnail", where: "last" }); ctx.place(left.el, { at: ".left-wrapper .redraw-avatar", where: "after" }); room.append(right.el);
  const hidden = b.hide;
  for (const el of hidden) el.setAttribute("data-rx-aved-hide", "");
  ctx.undo(() => { for (const el of hidden) el.removeAttribute("data-rx-aved-hide"); });
  for (const { box } of [view, left, right]) keys(ctx, box, s); // inside: from outside nobody sees that a text field has the focus

  // ── Roblox's grid ──
  const cards = new Set<HTMLElement>(), asked = new Set<number>() /* being looked up */, mark = (li: HTMLElement) => { const id = assetOf(li); if (id) li.dataset["rxStaged"] = asked.has(id) ? "wait" : s.draft.some((a) => a.id === id) ? "1" : "0"; else delete li.dataset["rxStaged"]; };
  ctx.each("li.item-card .item-card-thumb[data-thumbnail-target-id]", (t: HTMLElement) => {
    const li = t.closest<HTMLElement>("li.item-card");
    if (!li) return;
    cards.add(li); mark(li);
    return () => { cards.delete(li); delete li.dataset["rxStaged"]; };
  }, { attrs: ["data-thumbnail-target-id"] });
  s.watch(() => cards.forEach(mark));
  let through = false, before = Promise.resolve();
  ctx.on(window, "click", (e) => {
    const t = e.target as HTMLElement | null, li = t?.closest?.<HTMLElement>("li.item-card"), id = li && assetOf(li);
    if (through || !e.isTrusted || !t || !li || !id || !t.closest(".item-card-thumb, .item-card-thumb-container, .item-card-link")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const worn = s.draft.find((a) => a.id === id);
    if (worn) { s.toggle(worn); return; }
    if (asked.has(id)) return;
    asked.add(id); cards.forEach(mark);
    const found = findItems(ctx, [id], rules), era = s.era;
    found.catch(() => {}); // heard below, when its turn comes
    // in the order of the presses: of two shirts the last one stays on
    before = before.then(() => found).then((f) => {
      const item = f.items[0];
      if (era !== s.era) return;
      if (item) { if (!s.draft.some((a) => a.id === id)) s.toggle(item); return; }
      // Roblox's own way for what can't be worn like this (an emote, a bundle part)
      if (t.isConnected && assetOf(li) === id) { through = true; try { t.click(); } finally { through = false; } later(); }
    }, () => { if (!ctx.signal.aborted) say("That item couldn't be looked up. Try again.", "bad"); }).finally(() => { asked.delete(id); cards.forEach(mark); });
  }, { capture: true });

  // ── the avatar changed without us: an outfit card, the Body tab, another tab ──
  let timer: (() => void) | null = null, turn = 0;
  // only the newest one goes on asking
  const refresh = () => { const mine = ++turn; void ctx.again(async () => { if (mine !== turn) return; const l = await wornNow(ctx); if (mine === turn) s.take(l); }); }, later = () => { timer?.(); timer = ctx.after(2500, refresh); };
  onWorn(ctx, s.take); onTouched(ctx, refresh);
  ctx.on(document, "click", (e) => { const t = e.target as Element | null; if (e.isTrusted && t?.closest?.(".left-wrapper, .right-wrapper, .right-panel") && !t.closest("[id^=rx-]") && t.closest("li.item-card, button, input, select, [role=slider], [role=button], [role=menuitem]")) later(); }, { passive: true });
  ctx.on(window, "beforeunload", (e) => { if (s.dirty()) e.preventDefault(); });

  ctx.style(TAB_CSS);
  ctx.each("ul#horizontal-tabs > li", (li: HTMLElement) => { const k = li.classList.contains("rx-studio-tab") ? null : tabIcon(li.textContent ?? ""); if (!k) return; li.dataset["rxIco"] = k; return () => { delete li.dataset["rxIco"]; }; });
  return true;
}
