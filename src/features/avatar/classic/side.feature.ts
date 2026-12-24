// The quick tools under Roblox's preview: save or update an outfit, copy IDs, R6 or R15, the avatar tools, and the Advanced panel folded in.
import { h, type Feature, type Start } from "../../../core";
import { button, focused, mount } from "../../../ui";
import { select } from "../../../ui/float.shared";
import { collapse, disclosure, segments, swap } from "../../../ui/flow.shared";
import { textField } from "../../../ui/forms.shared";
import { copy } from "../../../ui/toast.shared";
import { MAX_OUTFIT_NAME, onWorn, outfitPage, setType, UnreadableError, viewer, wornNow, type AvatarType, type OutfitRef } from "../api/avatar.shared";
import { checkOutfitName, replaceOutfit, saveOutfit, type Saved } from "../api/outfits.shared";
import { assetIdsText } from "../look/text";
import { VIEW_CSS } from "../view.shared";
import { advanced, ADVANCED_CSS, reporter } from "./advancedPanel.shared";
import { onTouched, redraw, staged, studio, under } from "./page.shared";

export const feature: Feature = { on: "avatar.quick", pages: ["avatar"], when: { near: ".redraw-avatar, #avatar-react-container, #horizontal-tabs" } };

const CSS = `
.side{display:grid;gap:var(--rx-s2);min-width:0;margin-top:var(--rx-s3);padding-top:var(--rx-s3);border-top:1px solid var(--rx-line)}
.side>*{min-width:0}
.pair{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:var(--rx-s2)}
.form{padding:var(--rx-s1) 0 var(--rx-s2)}
.form .k-se{max-width:100%}`;
/** 50 outfits each: 1,000. An end, in case Roblox's token never stops. */
const MAX_PAGES = 20;
const SWITCH = ".avatar-type-toggle-scale button[role=switch]", QUESTION = ".foundation-web-dialog-overlay, [role=dialog]";
/** After a change that Roblox itself makes: it can be a moment behind, and its question takes the user a moment. */
const LOOKS = [1000, 3000, 7000];
/** A first read that failed for good is tried again by the next pointer or focus, but not more often than this. */
const REST_MS = 10_000;
const LOGIN = "Log in to Roblox first.", UNSAVED = "Save your changes first: an outfit is updated with what you wear.";

type Form = { el: HTMLElement; focus(): void };

export const start: Start = (ctx) => {
  const host = h("div", { id: "rx-side" }), root = mount(host, { signal: ctx.signal, closed: true, css: VIEW_CSS + ADVANCED_CSS + CSS }), { el: status, say } = reporter(ctx);

  // ── one at a time ──
  let running = false;
  const taken = (): boolean => { if (running) say("The last one is still running. Wait a moment."); return running; };
  /** false: something else is running, so nothing was started. */
  function only(busy: (on: boolean) => void, go: () => Promise<void>): boolean {
    if (taken()) return false;
    running = true; busy(true);
    void go().catch((e: unknown) => { if (!ctx.signal.aborted) say(e instanceof UnreadableError ? e.message : "Your avatar didn't load. Try again in a moment.", "bad"); }).finally(() => { running = false; busy(false); });
    return true;
  }

  // ── the form ──
  const room = h("div", { hidden: true });
  let form: Form | null = null, naming: Form | null = null, opener: HTMLElement | null = null;
  function open(next: Form, from: HTMLElement, take = true): void {
    say("");
    if (form) void swap(room, next.el, { from: "fade" }); else { room.replaceChildren(next.el); void collapse(room, true); }
    form = next; opener = from; if (take) next.focus();
  }
  function close(mine = form): void {
    if (!form || mine !== form) return;
    const inside = room.matches(":focus-within");
    form = null;
    void collapse(room, false).then(() => { if (!form) room.replaceChildren(); });
    if (inside) opener?.focus();
  }
  /** `field`, "Cancel" and the button that does it, if `check` finds nothing wrong. Cancel rests while that is on its way: it could not stop it any more. */
  function makeForm(field: HTMLElement, label: string, ready: boolean, focus: () => void, check: () => boolean, go: () => Promise<Saved>): { form: Form; send(): void; ready(): void } {
    const cancel = button({ label: "Cancel", kind: "quiet", size: "s", onPress: () => close(made) });
    const main = button({ label, size: "s", disabled: !ready, onPress: () => send() });
    const send = () => { if (!taken() && check()) only((on) => { main.set({ busy: on }); cancel.set({ disabled: on }); }, async () => {
      say("");
      const r = await go();
      if (r.ok) close(made);
      say(r.text, r.ok ? "good" : "bad");
    }); };
    const made: Form = { el: h("div", { class: "stack form" }, field, h("div", { class: "row" }, cancel.el, main.el)), focus };
    return { form: made, send, ready: () => main.set({ disabled: false }) };
  }

  // ── save as outfit ──
  const saveAs = button({ label: "Save as outfit", kind: "primary", size: "s", wide: true, onPress: () => {
    if (taken()) return;
    if (form && form === naming) { form.focus(); return; } // the typed name stays
    const name = textField({ label: "Name", size: "s", maxLength: MAX_OUTFIT_NAME, onInput: () => name.set({ error: null }), onSubmit: () => f.send() });
    const typed = () => name.input.value.trim(), focus = () => name.input.focus();
    const refuse = (error: string): false => { name.set({ error }); focus(); return false; };
    const f = makeForm(name.el, "Save", true, focus, () => { const why = checkOutfitName(typed()); return why === null || refuse(why); }, () => saveOutfit(ctx, typed()));
    naming = f.form; open(f.form, saveAs.el);
  } });
  ctx.each("#rx-aved-left", () => { saveAs.el.hidden = true; close(); return () => { saveAs.el.hidden = false; }; }); // its edits are not worn yet: this would save the old look

  // ── update outfit ──
  async function outfits(me: number): Promise<{ list: OutfitRef[]; missing: "" | "failed" | "more" }> {
    const all = new Map<number, OutfitRef>();
    let token = "", missing: "" | "failed" | "more" = "more";
    for (let i = 0; i < MAX_PAGES && missing === "more"; i++) {
      try { const p = await outfitPage(ctx, me, token); for (const o of p.data) all.set(o.id, o); token = p.next; if (!token) missing = ""; } catch { missing = "failed"; }
    }
    return { list: [...all.values()], missing };
  }
  /** true: said why not. */
  const unsaved = (): boolean => { if (!staged.dirty?.()) return false; close(); say(UNSAVED); return true; };
  const update = button({ label: "Update outfit", size: "s", onPress: () => { only((on) => update.set({ busy: on }), async () => {
    if (unsaved()) return;
    const me = viewer();
    if (!me) { say(LOGIN, "bad"); return; }
    say("");
    close(); // the new list takes this place soon: nobody should be typing in it then
    const { list, missing } = await outfits(me);
    if (ctx.signal.aborted) return;
    if (!list.length) { if (missing) say("Your outfits couldn't be loaded. Try again.", "bad"); else say("You haven't saved an outfit so far, so there is none to update."); return; }
    let chosen: OutfitRef | undefined;
    const byValue = new Map(list.map((o) => [`${o.id}`, o]));
    const pick = select({ label: "Outfit to update", hideLabel: true, size: "s", value: "", choices: [{ value: "", label: "Which outfit?", disabled: true }, ...Array.from(byValue, ([value, { name }]) => ({ value, label: name }))],
      onChange: (v) => { chosen = byValue.get(v); f.ready(); } });
    const f = makeForm(pick.el, "Replace with what you wear", false, () => pick.el.focus(), () => !!chosen && !unsaved(), () => replaceOutfit(ctx, chosen!));
    const at = document.activeElement;
    open(f.form, update.el, !at || at === document.body || focused(update.el) === update.el); // whoever types elsewhere by now goes on typing
    if (missing) say(missing === "failed" ? "Not all of your outfits could be loaded. Some are missing in this list." : `This list shows your first ${list.length} outfits, not all of them.`);
  }); } });

  // ── copy IDs ──
  const copyIds = button({ label: "Copy IDs", size: "s", onPress: () => { only((on) => copyIds.set({ busy: on }), async () => {
    say("");
    const text = assetIdsText(await wornNow(ctx));
    if (text) await copy(text, copyIds); else say("You wear no items, so there is nothing to copy.");
  }); } });

  // ── R6 / R15 ──
  let type: AvatarType | null = null, switching = false, missed = false, stamp = 0, live = false, asked = -Infinity, asking: Promise<void> | null = null, looks: (() => void)[] = [];
  const types = h("div");
  const fresh = () => segments<AvatarType | "">({ label: "Avatar type", value: type ?? "", size: "s", choices: [{ value: "R6", label: "R6" }, { value: "R15", label: "R15" }], onChange: (v) => { if (v) press(v); } });
  let sides = fresh();
  types.append(sides.el);
  function mark(next: AvatarType | null): void {
    type = next;
    if (next) { sides.set({ value: next }); return; }
    const inside = types.matches(":focus-within");
    sides = fresh(); types.replaceChildren(sides.el); // the kit can't take a mark away
    if (inside) sides.el.querySelector<HTMLElement>("[role=radio]")?.focus();
  }
  async function readType(): Promise<void> {
    if (switching) { missed = true; return; }
    const n = ++stamp, l = await wornNow(ctx);
    if (n === stamp) mark(l.type);
  }
  const sure = (): void => { asking ??= ctx.again(readType).finally(() => { asking = null; }); };
  const stopLooks = () => { for (const stop of looks) stop(); looks = []; };
  /** Something else may have changed the type: look a few times. Only the last look is asked again when it gets lost. */
  const follow = () => { stopLooks(); looks = LOOKS.map((ms, i) => ctx.after(ms, () => { if (i === LOOKS.length - 1) sure(); else readType().catch(() => {}); })); };
  function press(to: AvatarType): void {
    const went = only((on) => { switching = on; types.ariaBusy = String(on); }, async () => {
      stamp++; // a read asked before this is old
      live = true;
      const me = viewer(), r = me ? await setType(ctx, me, to) : { state: "refused" as const, why: LOGIN };
      stamp++;
      if (r.state === "done") { stopLooks(); missed = false; mark(to); redraw(); say(`Your avatar is ${to} now.`, "good"); return; }
      mark(type); say(r.why, "bad");
      if (missed) { missed = false; follow(); }
    });
    if (!went) mark(type);
  }
  onWorn(ctx, (l) => { stamp++; live = true; if (switching) type = l.type; else mark(l.type); });
  const touch = (e: Event) => {
    if (!e.isTrusted) return;
    live = true;
    if (type || asking || Date.now() - asked < REST_MS) return;
    asked = Date.now(); sure();
  };
  ctx.on(host, "pointerover", touch); ctx.on(host, "focusin", touch);
  // Roblox's own switch. That it is there, or gets its first value, is no reason to ask: a press is, and what changes after one
  let pressed = false, last: string | null | undefined;
  ctx.on(document, "click", (e) => {
    const at = e.isTrusted && e.target instanceof Element ? e.target : null;
    if (at?.closest(SWITCH)) pressed = live = true; else if (!pressed || !at?.closest(QUESTION)) return;
    follow();
  }, { capture: true });
  ctx.each(SWITCH, (el) => { const now = el.getAttribute("aria-checked"); if (live && last !== undefined && now !== last) follow(); last = now; }, { attrs: ["aria-checked"] });
  onTouched(ctx, () => { if (live) follow(); });
  ctx.back(3000, () => { if (live) sure(); });

  // ── the rest ──
  const tools = button({ label: "Open ROXTRA avatar tools", size: "s", wide: true, onPress: () => { if (studio.show) studio.show(); else say("The avatar tools are still loading. Try again in a moment."); } });
  const offer = () => { tools.el.hidden = !ctx.get("avatar.tools"); };
  offer(); ctx.watch(["avatar.tools"], offer);
  root.box.append(h("div", { class: "side" }, saveAs.el, h("div", { class: "pair" }, update.el, copyIds.el), room, types, status, tools.el,
    disclosure({ label: "Wear by ID, layers, adjust", body: () => advanced(ctx, say) }).el));
  return under(ctx, host);
};
