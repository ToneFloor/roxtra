// One setting: its words, its badges and its control.
import { iDown, iUp, iWarn } from "../../../ui/icons";
import { badge, button, collapse, colorField, enter, exit, h, select, slider, textField, toggle } from "./kit";
import { rangeText, type Opt, type Value } from "../model";
import { highlightRanges } from "../search";
import { foundText } from "./pick";

export type RowEnv = {
  /** Save it. false: it was not saved. */
  set(id: string, v: Value): Promise<boolean>;
  /** The long text under "Details". */
  details(id: string): Promise<string>;
  /** Go to another setting and point at it. */
  jump(id: string): void;
  /** An edit is over: the row may leave "Your changes" now. */
  done(id: string): void;
  reset(id: string): void;
  /** Panel in Roblox's page. */
  inRoblox: boolean;
  /** Shown under the row on narrow screens. */
  preview: ((id: string, box: HTMLElement) => void) | null;
};
type Control = { el: HTMLElement; draw(v: Value): void; able(on: boolean): void; /** Nothing here waits to be saved. */ calm(): boolean; /** Forget what was typed. */ drop(): void };
export type Row = Pick<Control, "draw" | "calm" | "drop"> & {
  readonly o: Opt;
  readonly el: HTMLElement;
  /** Why it can't be used now, or null. */
  block(why: { text: string; to: string | null } | null): void;
  /** Highlight a search, "" for none. */
  find(q: string, more: string): void;
  words(short: readonly (Node | string)[] | null): void;
  /** "Your changes" offers a reset per row. */
  resettable(on: boolean): void;
  focus(): void;
};

/** What an empty text box shows. These two hold many lines, the others one name or one address. */
const HINT: Readonly<Record<string, string>> = { "adv.customCss": "/* your css */", "home.greetingMine": "One per line, e.g. {time}, {name}! Ready to play?" };

function control(o: Opt, env: RowEnv): Control {
  const label = o.title, idle = { calm: () => true, drop: () => {} };
  const save = (v: Value) => { void env.set(o.id, v); };
  if (o.type === "toggle") {
    const t = toggle({ label, hideLabel: true, onChange: save });
    return { ...idle, el: t.el, draw: (v) => t.set({ checked: v === true }), able: (on) => t.set({ disabled: !on }) };
  }
  if (o.type === "select") {
    const s = select({ label, hideLabel: true, value: String(o.default), choices: o.choices ?? [], onChange: save });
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

function marked(text: string, q: string): (string | Node)[] {
  const out: (string | Node)[] = [];
  let at = 0;
  for (const [a, b] of highlightRanges(text, q)) { out.push(text.slice(at, a), h("mark", null, text.slice(a, b))); at = b; }
  return [...out, text.slice(at)];
}

export function makeRow(o: Opt, depth: number, env: RowEnv): Row {
  const c = control(o, env), lbl = h("span", { class: "lbl" }, o.title), short = h("p", { class: "short", id: `s-${o.id}` }, o.short);
  const badges = [
    o.does && !env.inRoblox ? badge(o.does, { tone: "warn", icon: iWarn }) : null,
    o.risk === "background" ? badge("Runs in the background") : null,
    o.risk === "launches" ? badge("Can launch Roblox", { tone: "warn", icon: iWarn }) : null,
  ];
  badges[0]?.classList.add("risk"); badges[1]?.classList.add("bgd"); badges[2]?.classList.add("launch");
  const acts = h("div", { class: "acts" }), txt = h("div", { class: "txt" }, h("div", { class: "top" }, lbl, badges), short, acts);
  const el = h("div", { class: `row t-${o.type}`, "data-id": o.id, style: depth ? `--d:${depth}` : null }, txt, h("div", { class: "ctl" }, c.el));
  const field = c.el.matches("button,input,textarea") ? c.el : c.el.querySelector<HTMLElement>("button,input,textarea") ?? c.el;
  field.setAttribute("aria-describedby", short.id);

  // ── details ──
  let box: HTMLElement | null = null, open = false, byFind = false;
  const facts = [o.needs === "login" ? "Needs you to be logged in to Roblox" : "", o.page ? `Works on ${o.page}` : ""].filter(Boolean).join(" · ");
  const more = button({ label: "Details", icon: iDown, kind: "quiet", size: "s", onPress: () => { byFind = false; void show(!open); } });
  more.el.classList.add("more-b"); more.el.setAttribute("aria-expanded", "false"); more.el.setAttribute("aria-label", `Details about ${o.title}`);
  const body = h("p", { class: "body" });
  async function show(on: boolean, text?: string, q = ""): Promise<void> {
    open = on;
    more.el.setAttribute("aria-expanded", String(on));
    if (!box) { box = h("div", { class: "more", hidden: true }, h("div", null, body, facts ? h("p", { class: "muted small" }, facts) : null)); acts.after(box); }
    if (on) {
      const words = text ?? await env.details(o.id).catch(() => "The details could not be loaded.");
      if (!open) return;
      body.replaceChildren(...marked(words, q));
    }
    void collapse(box, on);
  }
  acts.append(more.el);

  // ── preview under the row, on narrow screens ──
  if (env.preview) {
    const draw = env.preview, spot = h("div", { class: "peek-in", hidden: true });
    const b = button({ label: "Preview", icon: iDown, kind: "quiet", size: "s", onPress: () => { const on = !!spot.hidden; b.el.setAttribute("aria-expanded", String(on)); if (on) draw(o.id, spot); void collapse(spot, on); } });
    b.el.classList.add("peek-b"); b.el.setAttribute("aria-expanded", "false"); b.el.setAttribute("aria-label", `Preview of ${o.title}`);
    acts.append(b.el); el.append(spot);
  }

  // ── what is in the way ──
  let to: string | null = null;
  const need = button({ label: "", icon: iUp, kind: "quiet", size: "s", onPress: () => { if (to) env.jump(to); } });
  need.el.classList.add("requires"); need.el.hidden = true;
  acts.prepend(need.el);
  let back: HTMLElement | null = null;

  el.addEventListener("focusout", (e) => { if (!(e.relatedTarget instanceof Node && el.contains(e.relatedTarget)) && c.calm()) env.done(o.id); });
  return {
    o, el, draw: c.draw, calm: c.calm, drop: c.drop,
    block(why) {
      const was = !need.el.hidden;
      c.able(!why);
      el.classList.toggle("off", !!why);
      to = why?.to ?? null;
      if (why) { need.set({ label: why.text, disabled: !why.to, icon: why.to ? iUp : null }); if (!was) void enter(need.el, { from: "fade" }); }
      else if (was) void exit(need.el, { to: "fade", remove: false });
    },
    find(q, long) {
      lbl.replaceChildren(...marked(o.title, q));
      const line = q ? foundText(o, q) : o.short;
      short.replaceChildren(...marked(line, q));
      // found only in the long text: show where
      const deep = !!q && !highlightRanges(line, q).length && !highlightRanges(o.title, q).length && highlightRanges(long, q).length > 0;
      if (deep) { if (!open || byFind) { byFind = true; void show(true, long, q); } } else if (byFind) { byFind = false; void show(false); }
    },
    words(own) { short.replaceChildren(...(own ?? [o.short])); },
    resettable(on) {
      if (on && !back) { back = button({ label: "Reset", kind: "quiet", size: "s", onPress: () => env.reset(o.id) }).el; back.setAttribute("aria-label", `Reset ${o.title}`); acts.append(back); }
      if (back) back.hidden = !on;
    },
    focus: () => field.focus({ preventScroll: true }),
  };
}
