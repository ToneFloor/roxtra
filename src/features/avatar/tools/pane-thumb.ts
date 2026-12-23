// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (thumbnail customization ~34030-34560).
// How the camera frames your headshot and your full-body picture. Looking is always free; saving needs "Change profile thumbnail camera and pose".
import { h } from "../../../core";
import { forgetPictures } from "../../../core/lookups";
import { sleep } from "../../../core/net";
import { button } from "../../../ui";
import { segments, skeleton } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { slider, textField, toggle } from "../../../ui/forms.shared";
import { confirm } from "../../../ui/window.shared";
import { send } from "../api/avatar.shared";
import { emotesFromAvatar } from "../look/emotes";
import { AVATAR_URL } from "../look/steps";
import { CAM_RANGE, changedKinds, defaultState, describeThumbChange, normalizeCam, parseThumbState, previewCamera, resetStep, THUMB_KINDS, THUMB_LABEL, THUMB_READ_URL, thumbStep, type ThumbCam, type ThumbKind, type ThumbState } from "../look/thumbcam";
import { UnreadableError } from "../look/read";
import { read, thumb, type Life } from "../net";
import { failed } from "../view.shared";
import { moreEmotes, type Emotes } from "./ownedPage";
import type { Pane } from "./panel";
import { preview } from "./preview";

const stateNow = (life: Life): Promise<ThumbState> => read(life, THUMB_READ_URL, { fresh: true, private: true, retry: false, hidden: true, parse: (raw) => { const s = parseThumbState(raw); if (!s) throw new UnreadableError("thumbnail settings"); return s; } });

export const pane: Pane = (ctx, d) => {
  const kept = d.keep("thumb", () => ({ saved: null as ThumbState | null, draft: defaultState(), kind: "headshot" as ThumbKind })), owned = d.keep<Emotes>("owned-emotes", () => ({ rows: [], next: "" }));
  const view = preview(ctx, { height: 280, opts: { preview: true, autoRotate: false, camera: previewCamera(kept.kind, kept.draft[kept.kind]) } });
  const now = h("div", { class: "pic shot" }), form = h("div", { class: "stack" }), changes = h("ul", { class: "lines small" }), worn = new Map<number, string>();
  const poseName = (id: number) => worn.get(id) ?? owned.rows.find((e) => e.assetId === id)?.name ?? `emote #${id}`;
  const go = button({ label: "Review and save", kind: "primary", disabled: true, onPress: () => { void save(false); } });
  const undo = button({ label: "Undo changes", kind: "quiet", disabled: true, onPress: () => { if (kept.saved) kept.draft = structuredClone(kept.saved); build(); } });
  const reset = button({ label: "Back to Roblox's default", disabled: true, onPress: () => { void save(true); } });
  let turn = 0, named = () => {};
  const poses = () => {
    const now = kept.draft[kept.kind].poseAssetId, all = new Map([...worn, ...owned.rows.map((e) => [e.assetId, e.name] as const)]);
    if (now && !all.has(now)) all.set(now, poseName(now));
    return [{ value: "", label: "Standing" }, ...[...all].map(([k, label]) => ({ value: String(k), label }))];
  };

  async function showNow(): Promise<void> {
    const mine = ++turn, kind = kept.kind, from = kind === "headshot" ? "users/avatar-headshot" : "users/avatar";
    now.replaceChildren(skeleton("box", { height: 280 }));
    forgetPictures(from); // after a save it is drawn again
    const el = await Promise.race([thumb(ctx, from, d.uid, "420x420"), sleep(ctx, 30_000).then(() => null)]).then((src) => { if (!src) throw new Error("not drawn yet"); return h("img", { class: "on", src, alt: `Your ${THUMB_LABEL[kind].toLowerCase()} on Roblox` }); })
      .catch((e: unknown) => failed("Couldn't load the picture Roblox has now.", e, () => void showNow()));
    if (mine === turn && !ctx.signal.aborted) now.replaceChildren(el);
  }
  const lines = () => (kept.saved ? changedKinds(kept.saved, kept.draft).flatMap((k) => describeThumbChange(k, kept.saved![k], kept.draft[k], poseName)) : []);
  function change(p: Partial<ThumbCam>): void { kept.draft = { ...kept.draft, [kept.kind]: normalizeCam({ ...kept.draft[kept.kind], ...p }) }; after(); }
  function after(): void {
    const l = lines();
    view?.camera(previewCamera(kept.kind, kept.draft[kept.kind]));
    changes.replaceChildren(...l.map((x) => h("li", null, x)));
    go.set({ disabled: !l.length }); undo.set({ disabled: !l.length }); reset.set({ disabled: !kept.saved || !THUMB_KINDS.some((k) => kept.saved![k].custom) });
  }
  function build(): void {
    const c = kept.draft[kept.kind], off = !c.custom, pose = select({ label: "Pose", value: c.poseAssetId ? String(c.poseAssetId) : "", disabled: off, choices: poses(), onChange: (v) => { change({ poseAssetId: Number(v) || null }); build(); } });
    named = () => { pose.set({ choices: poses() }); after(); };
    const bar = (key: "fieldOfView" | "yaw" | "distanceScale", label: string, unit: string) => { const r = CAM_RANGE[key], s = slider({ label, min: r.min, max: r.max, step: r.step, value: c[key], disabled: off, format: (v) => `${v}${unit}`, onInput: (v) => { change({ [key]: v }); fix(); } }),
      box = textField({ label: `${label} value`, hideLabel: true, maxLength: 6, value: String(c[key]), disabled: off, onInput: (t) => { const n = Number(t.replace(",", ".")); if (t.trim() && Number.isFinite(n)) { change({ [key]: n }); s.set({ value: kept.draft[kept.kind][key] }); } }, onSubmit: () => fix() }),
      fix = () => box.set({ value: String(kept.draft[kept.kind][key]) }); // an exact number; past the end it becomes the end
      box.input.addEventListener("blur", fix);
      return h("div", { class: "exact" }, s.el, box.el); };
    const more = button({ label: owned.rows.length ? "Load more emotes" : "Load my emotes", size: "s", disabled: off, onPress: () => { more.set({ busy: true }); void moreEmotes(ctx, owned).then(build, () => { more.set({ busy: false }); if (!ctx.signal.aborted) d.say("Couldn't load your emotes. Try again in a moment.", "bad"); }); } });
    form.replaceChildren(
      toggle({ label: "Own camera and pose", checked: c.custom, onChange: (on) => { change({ custom: on }); build(); } }).el,
      bar("fieldOfView", "Field of view", "°"), bar("yaw", "Rotation", "°"),
      kept.kind === "headshot" ? bar("distanceScale", "Distance", "×") : h("p", { class: "small muted" }, "Roblox always fits the whole body in, so the distance is fixed."),
      pose.el,
      ...(owned.next === null ? [] : [h("div", null, more.el)]), ...(!off && c.poseAssetId ? [h("p", { class: "small muted" }, "The preview shows the camera only. The pose shows on Roblox after you save.")] : []));
    after();
  }
  async function save(back: boolean): Promise<void> {
    const { saved, draft } = kept;
    if (!saved) return;
    const kinds = back ? [...THUMB_KINDS] : changedKinds(saved, draft), said = back ? kinds.map((k) => `${THUMB_LABEL[k]}: back to Roblox's default camera and pose`) : lines();
    if (!kinds.length || !await confirm({ title: back ? "Go back to Roblox's default pictures?" : "Change your profile pictures?", confirm: back ? "Go back" : "Change them",
      body: h("div", null, h("ul", null, said.map((l) => h("li", null, l))), h("p", null, "Everyone sees these pictures. Roblox draws them again, which can take a minute.")) })) return;
    const b = back ? reset : go;
    b.set({ busy: true });
    const r = await send(ctx, d.uid, async () => {
      const cur = await stateNow(ctx);
      if (kinds.some((k) => changedKinds(saved, cur).includes(k))) return { error: "These settings changed somewhere else, so nothing was saved. Press Undo changes to see them." };
      return back ? resetStep(kinds) : thumbStep(Object.fromEntries(kinds.map((k) => [k, draft[k]])));
    }, poseName).finally(() => b.set({ busy: false }));
    d.say(r.state === "done" ? "Your profile pictures are changed." : r.why, r.state === "done" ? "good" : "bad");
    await load(r.state === "done" ? draft : saved);
  }
  /** `was`: the draft before the user's own changes. Those stay on top of what Roblox has. */
  async function load(was = kept.draft): Promise<void> {
    if (!kept.saved) form.replaceChildren(skeleton("text", { count: 5 }));
    try {
      const s = await stateNow(ctx), own = changedKinds(was, kept.draft).map((k) => [k, kept.draft[k]]);
      kept.saved = s; kept.draft = { ...structuredClone(s), ...Object.fromEntries(own) as Partial<ThumbState> };
      build(); void showNow();
    } catch (e) { if (!ctx.signal.aborted) form.replaceChildren(failed("Couldn't load your thumbnail settings.", e, () => { void load(was); })); }
  }
  // the emotes on your bar can be picked without another list
  void read(ctx, AVATAR_URL, { parse: emotesFromAvatar, private: true, maxAge: 60_000, retry: false }).then((s) => { for (const e of s) if (e) worn.set(e.assetId, e.name); named(); }, () => {});
  if (kept.saved) { build(); void showNow(); } else void load();
  const foot = h("div"), drawFoot = () => { if (!ctx.signal.aborted) foot.replaceChildren(ctx.get("avatar.thumbnailCamera") ? h("div", { class: "row" }, reset.el, undo.el, go.el) : h("p", { class: "small muted" }, "This is only a preview. To save it, turn on \"Profile picture pose and camera\" in the ROXTRA settings.")); };
  drawFoot(); ctx.watch(["avatar.thumbnailCamera"], drawFoot);
  d.watch(ctx, () => { if (d.look) view?.show(d.look); });
  return h("div", { class: "stack" },
    h("div", null, segments<ThumbKind>({ label: "Which picture", value: kept.kind, choices: THUMB_KINDS.map((k) => ({ value: k, label: THUMB_LABEL[k] })), onChange: (k) => { kept.kind = k; if (kept.saved) build(); void showNow(); } }).el),
    h("div", { class: "cols two" }, view ? h("div", null, h("h3", null, "Preview, roughly"), view.el) : null, h("div", null, h("h3", null, "On Roblox now"), now)), form, changes, foot);
};
