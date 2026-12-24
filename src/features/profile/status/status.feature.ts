// Somebody's status message in a bubble under their bio. On your own profile it is a button when editing is on.
import { h, type Feature, type Start } from "../../../core";
import { viewer } from "../../../core/net";
import { mask } from "../../../ui";
import { enter, MORE, oops, pageCss, real } from "../page.shared";
import { readStatus } from "../statusText";

export const feature: Feature = { on: "profile.status", pages: ["profile"], when: "now" }; // it pushes the page: asked long before Roblox draws it

const CSS = `
[data-rx=bubble]{margin-top:12px}[data-rx=bubble][hidden]{display:none}
.rx-bubble{display:block;width:fit-content;max-width:min(420px,100%);margin:0;padding:8px 14px;border:0;border-radius:4px 16px 16px 16px;background:var(--rx-surface-2);color:var(--rx-text-strong);font:inherit;text-align:start;overflow-wrap:anywhere}
button.rx-bubble{cursor:pointer;transition:background-color var(--rx-dur-1) var(--rx-ease)}button.rx-bubble:hover{background:var(--rx-press)}button.rx-bubble:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}
.rx-bubble.rx-empty{color:var(--rx-text-muted)}`;

/** Your own, as you saved it: the answer read before that is kept for five minutes, and Roblox's public copy can be older too. */
let saved = { uid: 0, status: "", at: 0 };
export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  let status = saved.uid === uid && Date.now() - saved.at < 300_000 ? saved.status : await readStatus(ctx, uid), placed = false;
  if (!await ctx.find(MORE)) return;
  const me = viewer(); // at the start the page did not say yet
  pageCss(CSS);
  const host = mask(h("div", { "data-rx": "bubble" }), "friends");
  const draw = () => {
    const edit = me === uid && ctx.get("profile.statusEdit");
    host.hidden = !status && !edit;
    if (host.hidden) return;
    const el = edit ? h("button", { type: "button", class: `rx-bubble${status ? "" : " rx-empty"}`, title: "Edit your status" }, status || "Add a status") : h("p", { class: "rx-bubble" }, status);
    if (edit) el.addEventListener("click", (e) => {
      if (real(e)) void import("./statusEdit").then((m) => m.editStatus(ctx, uid, (now) => { status = now; saved = { uid, status, at: Date.now() }; draw(); })).catch(oops);
    });
    host.replaceChildren(el);
    if (placed) return;
    placed = true;
    ctx.place(host, { at: MORE, where: "after" });
    void enter(host);
  };
  draw();
  if (me === uid) ctx.watch(["profile.statusEdit"], draw);
};
