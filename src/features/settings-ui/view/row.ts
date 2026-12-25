// One setting on one line: its name, how many options it has, and its control. What it does stands on the stage beside the list (stage.ts).
import { iDown, iInfo, iUp } from "../../../ui/icons";
import { button, collapse, colorField, enter, exit, h, iconButton, real, select, slider, textField, toggle } from "./kit";
import { many } from "../../../core/format";
import { rangeText, type Opt, type Value } from "../model";
import { highlightRanges } from "../search";

export type RowEnv = {
  /** Save it. false: it was not saved. */
  set(id: string, v: Value): Promise<boolean>;
  /** Go to another setting and point at it. */
  jump(id: string): void;
  /** An edit is over: the row may leave "Your changes" now. */
  done(id: string): void;
  reset(id: string): void;
  /** Open or close the options under it. */
  fold(id: string): void;
  /** Its words and its clip, right under the row: for a window without room for the stage. */
  about(id: string, box: HTMLElement): void;
  /** On a page that is not ours. */
  inRoblox: boolean;
};
export type Control = { el: HTMLElement; draw(v: Value): void; able(on: boolean): void; /** Nothing here waits to be saved. */ calm(): boolean; /** Forget what was typed. */ drop(): void };
export type Row = Pick<Control, "draw" | "calm" | "drop"> & {
  readonly o: Opt;
  readonly el: HTMLElement;
  /** It can't be used now. With words: why, and where to go. */
  block(off: boolean, why?: { text: string; to: string } | null): void;
  /** Found by a search: the words to mark, and the line under the name that says why. "" for none. */
  find(q: string, line?: string): void;
  /** Its options are shown (true), can be shown (false), or it has none here (null). */
  folded(open: boolean | null): void;
  /** "Your changes" offers a reset per row. */
  resettable(on: boolean): void;
  focus(): void;
};

/** What an empty text box shows. These two hold many lines, the others one name or one address. */
const HINT: Readonly<Record<string, string>> = { "adv.customCss": "/* your css */", "home.greetingMine": "One per line, e.g. {time}, {name}! Ready to play?" };

/** What changes the account, custom CSS, and every reset (it can switch such a setting back on): on Roblox's page only a press in plain sight counts, where the kit is
 *  happy with half. A page could fade this out under a picture of its own. */
export function plain<C extends { el: HTMLElement }>(c: C): C {
  for (const type of ["click", "keydown", "beforeinput"]) c.el.addEventListener(type, (e) => { if (!real(e, 0.95)) { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true });
  return c;
}
export const control = (o: Opt, env: Pick<RowEnv, "set" | "done" | "inRoblox">): Control => { const c = make(o, env); return env.inRoblox && (o.risk === "acts-on-account" || o.id === "adv.customCss") ? plain(c) : c; };
function make(o: Opt, env: Pick<RowEnv, "set" | "done">): Control {
  const label = o.title, idle = { calm: () => true, drop: () => {} };
  const save = (v: Value) => { void env.set(o.id, v); };
  if (o.type === "toggle") {
    const t = toggle({ label, hideLabel: true, onChange: save });
    return { ...idle, el: t.el, draw: (v) => t.set({ checked: v === true }), able: (on) => t.set({ disabled: !on }) };
  }
  if (o.type === "select") {
    const s = select({ label, hideLabel: true, size: "s", value: String(o.default), choices: o.choices ?? [], onChange: save });
    // the open list has the focus, not this row: without `calm` a row at its default left "Your changes" under the open list, and the focus with it
    return { ...idle, el: s.el, draw: (v) => s.set({ value: String(v) }), able: (on) => s.set({ disabled: !on }), calm: () => s.el.getAttribute("aria-expanded") !== "true" };
  }
  if (o.type === "range") {
    const say = (v: number) => { out.textContent = rangeText(o.id, v); };
    const out = h("output", { class: "val num" });
    let dragging = false, now = Number(o.default);
    const s = slider({ label, hideLabel: true, min: o.min ?? 0, max: o.max ?? 100, step: o.step, value: now, format: (v) => rangeText(o.id, v),
      onInput: (v) => { dragging = true; say(v); }, onChange: (v) => { dragging = false; save(v); } });
    const draw = (v: Value) => { now = Number(v); if (!dragging) { s.set({ value: now }); say(now); } };
    // a drag the browser takes away ends without a change event: go back to what is stored
    s.el.addEventListener("lostpointercapture", () => requestAnimationFrame(() => { if (dragging) { dragging = false; draw(now); } }));
    return { el: h("div", { class: "range" }, s.el, out), draw, able: (on) => s.set({ disabled: !on }), calm: () => !dragging, drop: () => { dragging = false; } };
  }
  if (o.type === "color") {
    let t = 0, next: string | null = null;
    const flush = () => { clearTimeout(t); if (next !== null) { const v = next; next = null; save(v); } };
    // the picker reports every movement; saving each one would restyle every open Roblox tab
    const c = colorField({ label, value: String(o.default), onChange: (v) => { next = v; clearTimeout(t); t = window.setTimeout(flush, 150); } });
    c.el.addEventListener("change", flush);
    return { el: c.el, draw: (v) => { if (next === null) c.set({ value: String(v) }); }, able: (on) => { c.el.inert = !on; }, calm: () => next === null, drop: () => { clearTimeout(t); next = null; } };
  }
  let t = 0, draft: string | null = null, saving: string | null = null, now = "";
  const f = textField({ label, hideLabel: true, rows: HINT[o.id] ? 5 : 2, maxLength: 100_000, placeholder: HINT[o.id] ?? "",
    onInput: (v) => { draft = v; f.set({ error: null }); again.el.hidden = true; clearTimeout(t); t = window.setTimeout(flush, 500); } });
  const again = button({ label: "Try again", kind: "quiet", size: "s", onPress: () => void flush() });
  again.el.hidden = true;
  const here = () => (f.input.getRootNode() as Document | ShadowRoot).activeElement === f.input;
  async function flush(): Promise<void> {
    clearTimeout(t);
    const mine = draft;
    if (mine === null || mine === saving) return; // leaving the field while it saves: a second save would call the first one done
    saving = mine;
    const ok = await env.set(o.id, mine);
    if (saving === mine) saving = null;
    if (draft !== mine) return; // typed on, or undone
    if (!ok) { f.set({ error: "Not saved. Your text is still here." }); void enter(again.el); return; }
    draft = null;
    if (!here()) env.done(o.id);
  }
  f.input.addEventListener("blur", () => { if (draft === null) f.set({ value: now }); else void flush(); });
  return {
    el: h("div", { class: "text" }, o.id === "adv.customCss" ? h("p", { class: "warn" }, "Careful: CSS from other people can hide or move buttons, including the ones that ask you to confirm. Only paste CSS you trust.") : null, f.el, again.el),
    draw: (v) => { now = String(v); if (draft === null && !here()) f.set({ value: now }); }, able: (on) => f.set({ disabled: !on }),
    calm: () => draft === null, drop: () => { clearTimeout(t); draft = saving = null; f.set({ value: now, error: null }); again.el.hidden = true; },
  };
}

export function marked(text: string, q: string): (string | Node)[] {
  const out: (string | Node)[] = [];
  let at = 0;
  for (const [a, b] of highlightRanges(text, q)) { out.push(text.slice(at, a), h("mark", null, text.slice(a, b))); at = b; }
  return [...out, text.slice(at)];
}

/** `options`: how many settings hang on it. */
export function makeRow(o: Opt, depth: number, options: number, env: RowEnv): Row {
  const c = control(o, env), lbl = h("span", { class: "lbl" }, o.title), line = h("p", { class: "line", hidden: true }), ctl = h("div", { class: "ctl" }, c.el);
  const field = c.el.matches("button,input,textarea") ? c.el : c.el.querySelector<HTMLElement>("button,input,textarea") ?? c.el;
  field.setAttribute("aria-description", o.short);

  const fold = options ? button({ label: many(options, "option"), icon: iDown, kind: "quiet", size: "s", onPress: () => env.fold(o.id) }).el : null;
  if (fold) { fold.classList.add("fold"); fold.setAttribute("aria-label", `${many(options, "option")} of ${o.title}`); }

  // ── what is in the way ──
  let to = "", back: HTMLElement | null = null, box: HTMLElement | null = null;
  const need = button({ label: "", icon: iUp, kind: "quiet", size: "s", onPress: () => env.jump(to) });
  need.el.classList.add("need"); need.el.hidden = true;

  // ── its words, where there is no stage ──
  const about = iconButton({ icon: iInfo, label: `About ${o.title}`, size: "s", onPress: () => {
    const open = !box || !!box.hidden;
    if (!box) { box = h("div", { class: "about", hidden: true }); el.append(box); }
    if (open) env.about(o.id, box);
    about.el.setAttribute("aria-expanded", String(open));
    void collapse(box, open);
  } });
  about.el.classList.add("info"); about.el.setAttribute("aria-expanded", "false");

  const el = h("div", { class: `row t-${o.type}`, "data-id": o.id, style: depth ? `--d:${depth}` : null }, h("div", { class: "name" }, lbl, about.el, fold, need.el, line), ctl);
  el.addEventListener("focusout", (e) => { if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) && c.calm()) env.done(o.id); });
  return {
    o, el, draw: c.draw, calm: c.calm, drop: c.drop,
    block(off, why) {
      c.able(!off);
      el.classList.toggle("off", off);
      if (why) { to = why.to; need.set({ label: why.text }); if (need.el.hidden) void enter(need.el, { from: "fade" }); }
      else if (!need.el.hidden) void exit(need.el, { to: "fade", remove: false });
    },
    find(q, text = "") {
      lbl.replaceChildren(...marked(o.title, q));
      line.hidden = !text;
      line.replaceChildren(...marked(text, q));
    },
    folded(open) { if (fold) { fold.hidden = open === null; fold.setAttribute("aria-expanded", String(!!open)); } },
    resettable(on) {
      if (on && !back) { const b = button({ label: "Reset", kind: "quiet", size: "s", onPress: () => env.reset(o.id) }); back = (env.inRoblox ? plain(b) : b).el; back.setAttribute("aria-label", `Reset ${o.title}`); ctl.prepend(back); }
      if (back) back.hidden = !on;
    },
    focus: () => field.focus({ preventScroll: true }),
  };
}
