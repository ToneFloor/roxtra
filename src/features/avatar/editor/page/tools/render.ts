// The picture Roblox's own servers make of this avatar, 720 by 720, also of what you have not saved.
import { h } from "../../../../../core";
import { many } from "../../../../../core/format";
import { button } from "../../../../../ui";
import { skeleton } from "../../../../../ui/flow.shared";
import { iDownload } from "../../../../../ui/icons";
import { lookToV2 } from "../../../look/groups";
import { renderAvatar } from "../../../api/render.shared";
import { renderBody } from "../../../viewer/model.shared";
import type { Screen } from "../app";
import { saveFile, shotName } from "../file";
import { same, type Doc } from "../state";
import { fetch } from "../wire";

const WHY = { login: "Log in to Roblox first.", rate: "Roblox wants a break before it draws the next one.", bad: "Roblox couldn't draw this avatar. An item in it may be gone.", state: "Roblox couldn't draw this avatar.", timeout: "Roblox took too long to draw it.", cancelled: "", error: "Roblox couldn't be reached." } as const;
export const screen: Screen = (e, ctx) => {
  const box = h("div"), again = button({ label: "Draw again", onPress: () => draw() }), get = button({ label: "Download", icon: iDownload, disabled: true, onPress: () => keep() }), stale = h("p", { class: "small muted", role: "status" });
  let of: Doc | null = null, src = "";
  async function draw(): Promise<void> {
    const d = e.store.doc;
    of = d; src = stale.textContent = "";
    get.set({ disabled: true }); again.set({ busy: true });
    box.replaceChildren(skeleton("box", { height: 420, width: 420 }));
    const body = renderBody(lookToV2(d.look)), r = await renderAvatar(ctx, { ...body, thumbnailConfig: { thumbnailId: 2, thumbnailType: "2d", size: "720x720" } }, () => ctx.signal.aborted || of !== d);
    if (ctx.signal.aborted || of !== d) return;
    again.set({ busy: false });
    if ("fail" in r) { box.replaceChildren(h("p", { role: "alert" }, WHY[r.fail] + (r.retryAfter ? ` Try again in ${many(Math.ceil(r.retryAfter), "second")}.` : ""))); return; }
    src = r.url.replace(/webp/i, (w) => w === "Webp" ? "Png" : "png");
    box.replaceChildren(h("img", { class: "view", alt: "This avatar, drawn by Roblox", src })); get.set({ disabled: false });
  }
  async function keep(): Promise<void> { get.set({ busy: true }); try { const r = await fetch(src); if (!r.ok) throw new Error(String(r.status)); saveFile(shotName(new Date(), "png").replace("Screenshot", "Roblox picture"), await r.blob()); } catch (x) { e.oops("The picture couldn't be downloaded.", x); } finally { get.set({ busy: false }); } }
  e.store.on((d) => { stale.textContent = of && !same(of, d) ? "You changed the avatar since this picture" : ""; }, ctx.signal);
  void draw();
  return h("div", { class: "form" }, h("p", { class: "muted" }, "Roblox's servers draw this one, in the pose Roblox uses for pictures."), box, h("div", { class: "actions keep" }, stale, again.el, get.el));
};
