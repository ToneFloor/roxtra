// Your two profile pictures: how Roblox shows them now, a rough 3D preview, and the camera and pose of each. Both are saved with one press.
import { h } from "../../../core";
import { forgetPictures } from "../../../core/lookups";
import { button } from "../../../ui";
import { select } from "../../../ui/float.shared";
import { segments, skeleton } from "../../../ui/flow.shared";
import { slider, textField, toggle } from "../../../ui/forms.shared";
import { confirm } from "../../../ui/window.shared";
import { ALWAYS, send } from "../api/avatar.shared";
import { emotesFromAvatar, type Emote } from "../look/emotes";
import { UnreadableError } from "../look/read";
import { AVATAR_URL } from "../look/steps";
import { CAM_RANGE, changedKinds, clampCam, defaultCam, defaultState, describeThumbChange, parseThumbState, previewCamera, sameOnWire, THUMB_KINDS, THUMB_LABEL, THUMB_READ_URL, thumbStep, type ThumbCam, type ThumbKind, type ThumbState } from "../look/thumbcam";
import { read, sleep, thumb, type Life } from "../net";
import { failed } from "../view.shared";
import { moreEmotes, type Emotes } from "./ownedPage";
import type { Pane } from "./panel";
import { preview } from "./preview";

/** States are replaced, never altered. `show`: the pane on screen, which can be a newer one than the pane a save was started in. */
type Kept = { kind: ThumbKind; saved: ThumbState | null; draft: ThumbState | null; slots: Emote[]; busy: "save" | "reset" | null; show(anew?: boolean): void };
type NumberKey = keyof typeof CAM_RANGE;
const PICTURE = { headshot: "users/avatar-headshot", fullBody: "users/avatar" } as const, ALT: Record<ThumbKind, string> = { headshot: "Your headshot on Roblox", fullBody: "Your full body on Roblox" };
/** `step`: of the slider. A distance is kept in hundredths, but an arrow key has to move it noticeably. */
const NUMBERS: readonly { key: NumberKey; label: string; unit: string; step: number }[] = [
  { key: "fieldOfView", label: "Field of view", unit: "°", step: CAM_RANGE.fieldOfView.step }, { key: "yaw", label: "Rotation", unit: "°", step: CAM_RANGE.yaw.step }, { key: "distanceScale", label: "Distance", unit: "×", step: 0.05 },
];
const HEIGHT = 280 /* .shot in panel.ts */, DRAWN_MS = 30_000, LOOK_AGAIN_MS = 2000;

const CHOICES = THUMB_KINDS.map((value) => ({ value, label: THUMB_LABEL[value] }));

function readable(answer: unknown): ThumbState {
  const state = parseThumbState(answer);
  if (state) return state;
  throw new UnreadableError("profile picture settings");
}
/** What Roblox has this moment. Also asked inside a save, so a hidden tab must not hold it up. */
const settingsNow = (life: Life) => read(life, THUMB_READ_URL, { parse: readable, hidden: true, private: true, fresh: true, retry: false });
const nothingYet = (): Kept => ({ saved: null, draft: null, busy: null, kind: "headshot", slots: [], show() {} });

export const pane: Pane = (ctx, d) => {
  const kept = d.keep("thumb", nothingYet);
  const owned = d.keep("owned-emotes", (): Emotes => ({ next: "", rows: [] }));
  const canSave = () => ctx.get("avatar.thumbnailCamera") === true;
  function nameOf(id: number): string {
    const same = (e: Emote) => e.assetId === id, known = kept.slots.find(same) ?? owned.rows.find(same);
    return known ? known.name : `#${id}`;
  }
  /** The camera in view. */
  const cam = (): ThumbCam => (kept.draft ? kept.draft[kept.kind] : defaultCam());
  function edit(part: Partial<ThumbCam>): void {
    const { draft, kind } = kept;
    if (!draft) return;
    kept.draft = { ...draft, [kind]: { ...draft[kind], ...part } };
    draw();
  }

  // ── the picture Roblox has now. Asked once for each kind, and after a save ──
  const shot = h("div", { style: { minHeight: `${HEIGHT}px` } });
  let asked: Partial<Record<ThumbKind, Promise<string | null>>> = {}, turn = 0;
  const forget = () => { asked = {}; for (const k of THUMB_KINDS) forgetPictures(PICTURE[k]); };
  function showPicture(): void {
    const kind = kept.kind, mine = ++turn, current = () => mine === turn && !ctx.signal.aborted;
    const wrong = (e: unknown) => { if (current()) shot.replaceChildren(failed("Couldn't load this picture.", e, () => { if (current()) { delete asked[kind]; forgetPictures(PICTURE[kind]); showPicture(); } })); };
    shot.replaceChildren(skeleton("box", { height: HEIGHT }));
    const answer = asked[kind] ??= thumb(ctx, PICTURE[kind], d.uid, "420x420");
    const stop = ctx.after(DRAWN_MS, () => wrong(null)); // one that comes later still takes its place
    answer.then((src) => {
      stop();
      if (!current()) return;
      if (!src) { wrong(null); return; }
      const img = h("img", { alt: ALT[kind], decoding: "async" });
      img.addEventListener("load", () => img.classList.add("on"), { once: true });
      img.addEventListener("error", () => wrong(null), { once: true });
      img.src = src;
      shot.replaceChildren(h("div", { class: "pic shot" }, img));
    }, (e: unknown) => { stop(); if (asked[kind] === answer) delete asked[kind]; wrong(e); });
  }

  // ── the controls. Made once and only set afterwards, so the focus stays where it is ──
  const which = segments({ label: "Picture", choices: CHOICES, value: kept.kind, onChange(kind) {
    kept.kind = kind;
    draw(); showPicture();
  } });
  const own = toggle({ label: "Own camera and pose", onChange: (on) => edit({ custom: on }) });
  let typing: NumberKey | null = null;
  const numbers = NUMBERS.map(({ key, label, unit, step }) => {
    const range = CAM_RANGE[key];
    let before = 0; // the value when the typing began
    const bar = slider({ label, min: range.low, max: range.high, step, value: range.usual, onInput: (v) => edit({ [key]: clampCam(v, range) }),
      format: (v) => `${Math.abs(cam()[key] - v) <= step / 2 ? cam()[key] : v}${unit}` }); // a saved 1.23 stands between two steps of the slider
    const box = textField({ label: `${label} value`, hideLabel: true, value: "", type: "number", maxLength: 8, onSubmit: () => leave(), onInput: (text) => {
      if (typing !== key) { typing = key; before = cam()[key]; }
      const n = clampCam(text, { ...range, usual: NaN });
      edit({ [key]: Number.isNaN(n) ? before : n });
    } });
    const leave = () => { if (typing === key) typing = null; box.set({ value: String(cam()[key]) }); };
    ctx.on(box.input, "blur", leave);
    return { key, el: h("div", { class: "exact" }, bar.el, box.el), set(c: ThumbCam) {
      bar.set({ value: c[key], disabled: !c.custom }); box.set({ disabled: !c.custom, ...(typing === key ? {} : { value: String(c[key]) }) });
    } };
  });
  const distance = h("div", null, numbers.find((n) => n.key === "distanceScale")!.el), whole = h("p", { class: "small muted" }, "Distance: Roblox always fits your whole body in.");
  const pose = select<string>({ label: "Pose", value: "0", choices: [{ value: "0", label: "None" }], onChange: (v) => edit({ poseAssetId: Number(v) || null }) });
  const more = button({ label: "Load your emotes", size: "s", onPress: () => { void loadMore(); } }), poseNote = h("p", { class: "small muted" }, "The preview shows only the camera. The pose appears on Roblox after saving.");
  const controls = h("div", { class: "stack" }, own.el, ...numbers.filter((n) => n.key !== "distanceScale").map((n) => n.el), distance, whole, h("div", { class: "row" }, pose.el, owned.next === null ? null : more.el), poseNote);
  const form = h("div"), changes = h("ul", { class: "lines small" }), foot = h("div");
  const go = button({ label: "Review and save", kind: "primary", onPress: () => { void save("save"); } }), undo = button({ label: "Undo changes", kind: "quiet", onPress: () => { kept.draft = kept.saved; draw(); } });
  const reset = button({ label: "Back to Roblox's default", kind: "quiet", onPress: () => { void save("reset"); } }), buttons = h("div", { class: "row" }, reset.el, undo.el, go.el);
  const hint = h("p", { class: "small muted" }, "What you set here is only a preview. To keep it, first allow \"Profile picture pose and camera\" in the ROXTRA settings.");
  const view = preview(ctx, { height: HEIGHT, opts: { preview: true, autoRotate: false } });

  function draw(): void {
    const { saved, draft, kind, busy } = kept, c = cam(), full = kind === "fullBody";
    view?.camera(previewCamera(kind, c));
    own.set({ checked: c.custom });
    for (const n of numbers) n.set(c);
    distance.hidden = full; whole.hidden = !full;
    const inSlots = kept.slots.map((e) => e.assetId), used = [c.poseAssetId, saved?.[kind].poseAssetId ?? null].filter((id) => id !== null);
    pose.set({ value: String(c.poseAssetId ?? 0), disabled: !c.custom, choices: [{ value: "0", label: "None" }, ...[...new Set([...inSlots, ...owned.rows.map((e) => e.assetId), ...used])].map((id) => ({ value: String(id), label: nameOf(id) }))] });
    more.set({ label: owned.next ? "Load more emotes" : "Load your emotes", disabled: !c.custom });
    poseNote.hidden = !c.custom || !c.poseAssetId;
    const changed = saved && draft ? changedKinds(saved, draft) : [];
    changes.replaceChildren(...(saved && draft ? changed.flatMap((k) => describeThumbChange(k, saved[k], draft[k], nameOf)) : []).map((l) => h("li", null, l)));
    go.set({ busy: busy === "save", disabled: !changed.length || busy === "reset" }); undo.set({ disabled: !changed.length || !!busy });
    reset.set({ busy: busy === "reset", disabled: !saved || !THUMB_KINDS.some((k) => saved[k].custom) || busy === "save" });
    if (saved && !controls.isConnected) form.replaceChildren(controls);
  }

  async function load(): Promise<void> {
    form.replaceChildren(skeleton("box", { height: 320 }));
    try { const s = await settingsNow(ctx); kept.saved ??= s; kept.draft ??= s; draw(); }
    catch (e) { if (!ctx.signal.aborted) form.replaceChildren(failed("Couldn't load your profile picture settings.", e, () => { void load(); })); }
  }
  async function loadMore(): Promise<void> {
    more.set({ busy: true });
    try { await moreEmotes(ctx, owned); } catch { if (!ctx.signal.aborted) d.say("Couldn't load your emotes. Try again.", "bad"); }
    if (ctx.signal.aborted) return;
    more.set({ busy: false }); draw();
    if (owned.next !== null) return;
    const focused = (more.el.getRootNode() as Document | ShadowRoot).activeElement === more.el;
    more.el.remove();
    if (focused) pose.el.focus();
  }

  // ── saving ──
  let question: AbortController | null = null;
  /** What Roblox has now. A picture with a change of the user's own keeps it. */
  function follow(now: ThumbState): void {
    const { saved, draft } = kept;
    if (!saved || !draft) return;
    const mine = new Set(changedKinds(saved, draft)), pick = (k: ThumbKind) => (mine.has(k) ? draft[k] : now[k]);
    kept.saved = now; kept.draft = { headshot: pick("headshot"), fullBody: pick("fullBody") };
  }
  async function save(what: "save" | "reset"): Promise<void> {
    const { saved, draft } = kept;
    if (!saved || !draft || kept.busy || question || !canSave()) return;
    const back = what === "reset", target = back ? defaultState() : draft, kinds = back ? THUMB_KINDS : changedKinds(saved, draft);
    if (!kinds.length) return;
    const sent: Partial<ThumbState> = Object.fromEntries(kinds.map((k) => [k, target[k]])), ask = question = new AbortController();
    const yes = await confirm({ title: back ? "Go back to Roblox's default?" : "Save these changes to your profile pictures?", confirm: back ? "Go back" : "Change them", signal: AbortSignal.any([ctx.signal, ask.signal]),
      body: h("div", null, h("ul", null, kinds.flatMap((k) => describeThumbChange(k, saved[k], target[k], nameOf)).map((l) => h("li", null, l))), h("p", null, "Everyone on Roblox sees these pictures. Roblox needs a while to draw them.")) }).finally(() => { question = null; });
    if (!yes || !canSave() || ctx.signal.aborted) return;
    kept.busy = what; draw();
    try {
      const r = await send(ctx, d.uid, async () => {
        const now = await settingsNow(ctx);
        if (!canSave()) return { error: "Saving profile pictures was turned off, so nothing was sent." };
        if (kinds.some((k) => !sameOnWire(k, now[k], saved[k]))) return { error: "Your profile pictures were changed somewhere else, so nothing was saved. Press Undo changes to see how they are now." };
        return thumbStep(sent);
      }, nameOf);
      const shows = (s: ThumbState | null) => !!s && kinds.every((k) => sameOnWire(k, s[k], target[k]));
      let now: ThumbState | null = null, done = r.state === "done";
      // from here on it goes on when the user is at another tab: what is kept has to be right when they come back
      const look = async () => { now = await settingsNow(ALWAYS).catch(() => null) ?? now; return shows(now); };
      const worked = () => { // at once: the next read can fail, or be a moment behind
        const at = kept.draft ?? draft, pick = (k: ThumbKind) => (kinds.includes(k) && sameOnWire(k, at[k], draft[k]) ? target[k] : at[k]);
        kept.saved = { ...(kept.saved ?? saved), ...sent }; kept.draft = { headshot: pick("headshot"), fullBody: pick("fullBody") };
      };
      if (done) { worked(); d.say("Your profile picture settings are saved. Roblox needs a while to draw them.", "good"); await look(); }
      else if (await look()) done = r.state === "unknown";
      else if (r.state === "unknown") { await sleep(ALWAYS, LOOK_AGAIN_MS); done = await look(); }
      if (r.state !== "done") {
        if (done) { worked(); d.say("Roblox did not answer, but your profile picture settings are saved.", "good"); }
        else d.say(r.why, "bad");
      }
      if (now) follow(done ? { ...(now as ThumbState), ...sent } : now);
    } finally { kept.busy = null; kept.show(true); }
  }

  ctx.watch(["avatar.thumbnailCamera"], () => { if (!canSave()) question?.abort(); foot.replaceChildren(canSave() ? buttons : hint); });
  foot.append(canSave() ? buttons : hint);
  kept.show = (anew) => { if (ctx.signal.aborted) return; draw(); if (anew) { forget(); showPicture(); } };
  kept.show();
  if (!kept.saved) void load();
  forget(); showPicture();
  read(ctx, AVATAR_URL, { parse: emotesFromAvatar, private: true, maxAge: 60_000, retry: false }).then((s) => { kept.slots = s.filter((e) => e !== null); draw(); }, () => {}); // without it the list of poses is only shorter
  if (view) d.watch(ctx, () => view.show(d.look));
  return h("div", { class: "stack" }, which.el,
    h("div", { class: "cols two" }, view && h("div", { class: "stack" }, h("h3", null, "Rough preview"), view.el, h("p", { class: "small muted" }, "Roblox frames the picture itself, so it will look a little different.")), h("div", { class: "stack" }, h("h3", null, "On Roblox now"), shot)),
    form, changes, foot);
};
