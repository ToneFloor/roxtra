// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Its avatar page quick actions (main-deferred/chunk-97.js, chunk-118.js). Only the behaviour.
// Quick tools under Roblox's avatar preview: save or update an outfit, copy ids, R6 / R15, redraw, and "Advanced" folded in. Nothing is asked
// for at page load; what you wear is read when the pointer or the focus first reaches the block.
import { h, type Feature, type Start } from "../../../core";
import { button, mount } from "../../../ui";
import { collapse, disclosure, segments, swap } from "../../../ui/flow.shared";
import { textField } from "../../../ui/forms.shared";
import { select } from "../../../ui/float.shared";
import { confirm } from "../../../ui/window.shared";
import { checkOutfitName, createOutfitStep, onWorn, outfitPage, overwriteOutfitStep, send, setType, viewer, wornNow, type AvatarType, type OutfitRef } from "../api/avatar.shared";
import { ApiError } from "../net";
import { assetIdsText } from "../look/text";
import { copyText, VIEW_CSS } from "../view.shared";
import { advanced, ADVANCED_CSS, reporter } from "./advanced.shared";
import { redraw, redrawLine } from "./page.shared";

export const feature: Feature = { on: "avatar.quick", pages: ["avatar"], when: { near: ".redraw-avatar, #avatar-react-container" } };

const CSS = `${VIEW_CSS}${ADVANCED_CSS}
.side{display:grid;gap:var(--rx-s2);margin-top:var(--rx-s3);padding-top:var(--rx-s3);border-top:1px solid var(--rx-line);text-align:start}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(108px,1fr));gap:var(--rx-s2)}
.form{display:grid;gap:var(--rx-s2);padding-top:var(--rx-s1)}`;
const NOT_READ = "Your avatar could not be read. Try again.", LOGIN = "Sign in to Roblox first.";

export const start: Start = (ctx) => {
  const host = h("div", { id: "rx-side" }), root = mount(host, { signal: ctx.signal, closed: true, css: CSS }), { el: status, say } = reporter(ctx);
  const form = h("div", { hidden: true });
  let busy = false;
  /** One thing at a time. `work` says what to show. */
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    busy = true;
    try { await work(); } catch (e) { if (!ctx.signal.aborted) say(e instanceof Error && !(e instanceof ApiError) ? e.message : NOT_READ, "bad"); } finally { busy = false; }
  };
  const openForm = (...kids: HTMLElement[]) => { say(""); void swap(form, h("div", { class: "form" }, kids), { from: "fade" }); void collapse(form, true); };
  const closeForm = () => { void collapse(form, false); };
  const cancel = () => button({ label: "Cancel", kind: "quiet", size: "s", onPress: closeForm }).el;

  // ── save as a new outfit ──
  const save = button({ label: "Save as outfit", kind: "primary", size: "s", onPress: () => {
    const name = textField({ label: "Outfit name", maxLength: 100, onInput: () => name.set({ error: null }), onSubmit: () => submit() });
    const go = button({ label: "Save", size: "s", onPress: () => submit() });
    const submit = () => {
      const text = name.input.value.trim(), wrong = checkOutfitName(text), me = viewer();
      if (wrong) { name.set({ error: wrong }); name.input.focus(); return; }
      if (!me) { say(LOGIN, "bad"); return; }
      void run(async () => {
        go.set({ busy: true });
        const r = await send(ctx, me, async () => createOutfitStep(text, await wornNow(ctx))).finally(() => go.set({ busy: false }));
        if (r.state === "done") { closeForm(); say(`Saved "${text}". Open Avatars again to see it.`, "good"); }
        else say(r.state === "unknown" ? "Roblox did not answer, so the outfit may be saved. Look in Avatars before you try again." : r.why, "bad");
      });
    };
    openForm(name.el, h("div", { class: "row" }, go.el, cancel()));
    name.input.focus();
  } });

  // ── put the current look into an outfit you have ──
  const update = button({ label: "Update outfit", size: "s", onPress: () => { void run(async () => {
    const me = viewer();
    if (!me) { say(LOGIN, "bad"); return; }
    update.set({ busy: true });
    const all: OutfitRef[] = [];
    let missing = false;
    try {
      for (let page = 0, token = ""; page < 4; page++) { const p = await outfitPage(ctx, me, token); all.push(...p.data); if (!(token = p.next)) break; }
    } catch { missing = true; } finally { update.set({ busy: false }); }
    if (ctx.signal.aborted) return;
    if (!all.length) { say(missing ? "Your outfits could not be loaded. Try again." : "You have no outfits yet.", "bad"); return; }
    let picked: OutfitRef | undefined;
    const pick = select({ label: "Outfit", value: "", choices: [{ value: "", label: "Pick one" }, ...all.map((o) => ({ value: String(o.id), label: o.name }))], onChange: (v) => { picked = all.find((o) => String(o.id) === v); go.set({ disabled: !picked }); } });
    const go = button({ label: "Replace it", size: "s", disabled: true, onPress: () => { const o = picked; if (o) void run(async () => {
      if (!await confirm({ title: `Replace "${o.name}"?`, body: "What you wear now takes its place. What was saved in this outfit is gone.", confirm: "Replace", danger: true })) return;
      go.set({ busy: true });
      const r = await send(ctx, me, async () => overwriteOutfitStep(o.id, o.name, await wornNow(ctx))).finally(() => go.set({ busy: false }));
      if (r.state === "done") { closeForm(); say(`"${o.name}" is now what you wear.`, "good"); } else say(r.why, "bad");
    }); } });
    openForm(pick.el, h("div", { class: "row" }, go.el, cancel()));
    if (missing) say("Not all of your outfits could be loaded.", "bad");
  }); } });

  const copy = button({ label: "Copy ids", size: "s", onPress: () => { void run(async () => {
    const look = await wornNow(ctx), ok = await copyText(assetIdsText(look));
    say(ok ? `Copied ${look.assets.length} item id${look.assets.length === 1 ? "" : "s"}.` : "The clipboard did not take it.", ok ? "good" : "bad");
  }); } });

  // ── R6 / R15 ──
  let type: AvatarType | null = null;
  const typeBox = h("div");
  const showType = (t: AvatarType | null) => {
    type = t;
    typeBox.replaceChildren(segments<"R6" | "R15" | "">({ label: "Avatar type", value: t ?? "", choices: [{ value: "R6", label: "R6" }, { value: "R15", label: "R15" }], onChange: (v) => { void run(async () => {
      const me = viewer(), before = type;
      if (!v || v === before) return;
      if (!me) { say(LOGIN, "bad"); showType(before); return; }
      const r = await setType(ctx, me, v);
      if (r.state === "done") { type = v; redraw(); say(`You are ${v} now.`, "good"); } else { showType(before); say(r.why, "bad"); }
    }); } }).el);
  };
  showType(null);
  const peek = () => { off.abort(); void wornNow(ctx).then((l) => showType(l.type), () => {}); }, off = new AbortController();
  for (const type of ["pointerenter", "focusin"]) ctx.on(host, type, peek, { signal: off.signal });
  onWorn(ctx, (l) => { if (l.type !== type) showType(l.type); });

  root.box.append(h("div", { class: "side" }, save.el, h("div", { class: "two" }, update.el, copy.el), form,
    h("div", { class: "two" }, typeBox, button({ label: "Redraw", size: "s", onPress: () => redraw() }).el), status,
    disclosure({ label: "Wear by id, worn items, adjust", body: () => advanced(ctx, say) }).el));
  ctx.place(host, { at: redrawLine });
};
