// Somebody's status message in a bubble under their bio: the "s:" line of their About text. On your own profile it is a button when editing is on.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/status.js, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { viewer } from "../../../core/net";
import { mask } from "../../../ui";
import { enter, MORE, oops, pageCss, real } from "../page.shared";
import { readStatus } from "../statusText";

export const feature: Feature = { on: "profile.status", pages: ["profile"], when: "dom" }; // it pushes the page: asked before Roblox draws it

const CSS = `.rx-bubble{display:inline-block;max-width:min(420px,100%);margin:12px 0 0;padding:8px 16px;border:0;border-radius:4px 16px 16px;background:var(--rx-surface-3);color:var(--rx-text-strong);font:500 14px/20px var(--rx-font);text-align:start;overflow-wrap:anywhere}
button.rx-bubble{cursor:pointer;transition:background-color var(--rx-dur-1) var(--rx-ease)}button.rx-bubble:hover{background:var(--rx-press)}button.rx-bubble:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}button.rx-bubble.rx-empty{color:var(--rx-text-muted)}`;

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  const mine = viewer() === uid;
  let status = await readStatus(ctx, uid);
  if (!mine && !status || !await ctx.find(MORE)) return;
  const host = mask(h("div", { "data-rx": "bubble" }), "friends");
  const draw = () => {
    const edit = mine && ctx.get("profile.statusEdit");
    const el = edit ? h("button", { type: "button", class: `rx-bubble${status ? "" : " rx-empty"}`, title: "Edit your status" }, status || "Add a status") : status ? h("p", { class: "rx-bubble" }, status) : null;
    if (edit) el!.addEventListener("click", (e) => { if (real(e)) void import("./statusEdit").then((m) => m.editStatus(ctx, uid, (now) => { status = now; draw(); })).catch(oops); });
    host.replaceChildren(...el ? [el] : []);
    if (el) void enter(el, { from: "scale" });
  };
  pageCss(CSS);
  ctx.place(host, { at: MORE, where: "after" });
  draw();
  if (mine) ctx.watch(["profile.statusEdit"], draw);
};
