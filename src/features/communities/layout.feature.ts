// "Edit layout", a small icon button beside Roblox's "..." menu, in a small window a pill, and the layout itself while the page is open: other tabs, edits, the switch.
import { h, type Feature, type Start } from "../../core";
import { iconButton, mount, moving, MS, pose, run, type Job } from "../../ui";
import { clean, keep, KEY, listFor, paint } from "./layout";
import { pill } from "./pill";
import { load, onChange } from "./saved";

const ROW = ".group-profile-header-info .actions-container";
export const feature: Feature = { on: "groups.layout", pages: ["communities"], when: { near: ROW } }; // the first paint is layout.early.ts; this can wait for the header
const SLIDERS = "M4 7h10M18 7h2M4 17h2M10 17h10M18 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M10 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0";
const PARTS = ".group-profile-header>*,.group-details .tab-content>:not(ng-container),.group-details .tab-content>ng-container>*";

/** `change` only sets CSS; the parts then glide from where they were. */
function glideParts(change: () => void): void {
  const els = [...document.querySelectorAll<HTMLElement>(PARTS)], was = els.map((el) => el.getBoundingClientRect());
  change();
  const now = els.map((el) => ({ r: el.getBoundingClientRect(), y: moving(el) ? pose(el).y : 0 })); // y: how far a running glide still has to go
  void run(els.flatMap((el, i): Job[] => {
    const a = was[i]!, { r, y } = now[i]!;
    if (!r.height) return [];
    if (!a.height) return [{ el, from: { o: 0 } }]; // was hidden
    const from = a.top - r.top + y;
    return from ? [{ el, from: { y: from }, exact: true, ms: MS.slow }] : [];
  }));
}

export const start: Start = async (ctx) => {
  const id = ctx.page.id;
  if (!id) return;
  let all = clean(await load(null, KEY));
  if (ctx.signal.aborted) return;
  const draw = () => paint(listFor(all, String(id)));
  draw();
  ctx.url(draw);
  onChange(ctx, null, KEY, (raw) => { all = clean(raw); keep(true, all); glideParts(draw); put(); });
  ctx.undo(() => { glideParts(() => paint(null)); if (!ctx.get("groups.layout")) keep(false, all); });

  // Roblox's button gives way for ours: in a small window its "..." was pushed out of the page
  ctx.style(".group-profile-header-info .actions-btn-container{min-width:min-content!important;flex:0 1 255px}.group-profile-header-info .actions-btn-container>button{white-space:nowrap}");
  const press = (from: HTMLElement) => import("./layout-editor").then((m) => m.editLayout(ctx, String(id), from));
  // not the small size: it stands in one row with Roblox's own buttons, 40 px high
  const host = h("div", { id: "rx-cl-btn" }), edit = iconButton({ label: "Edit layout", icon: SLIDERS, kind: "normal", onPress: () => press(edit.el) });
  mount(host, { signal: ctx.signal }).box.append(edit.el);
  const small = matchMedia("(max-width:1000px)"); // there it left the community's name 95 px
  let low: boolean | undefined, out: (() => Promise<void>) | undefined;
  function put(): void {
    const now = small.matches && !listFor(all, String(id)).hidden.includes("stats"); // hidden with the pills, nobody could bring them back
    if (now === low) return;
    low = now; void out?.();
    out = now ? pill(ctx, "layout", "Edit layout", "Arrange or hide the parts of this page", { press }).out : ctx.place(host, { at: ROW, where: "first" });
  }
  put(); ctx.on(small, "change", put);
};
