// "Explore" beside the friend counts: the avatar in 3D and as a picture, passes, hidden experiences, and the quick links
// (profile.links): inventory and favorites as windows too, then Rolimons and the ID. One button for five settings; with one of the four tools on alone it is that one. Nothing is loaded or asked before a press.
import { h, type Feature, type Start } from "../../../core";
import { iDown } from "../../../ui/icons";
import { CONTENT, COUNTS, icon, oops, real } from "../page.shared";
import { pill } from "../pill.shared";

const TOOLS = [["profile.avatar3d", "3D avatar", "avatar3d"], ["profile.avatarDownload", "Save avatar picture", "savePicture"], ["profile.passes", "Passes for sale", "passes"], ["profile.hiddenGames", "Hidden games", "hidden"]] as const;
const WINDOWS = [["Inventory", "inventory"], ["Favorites", "favorites"]] as const, LINKS = [["Rolimons", "rolimons"], ["Copy ID", "copyId"]] as const; // profile.links
const IDS = [...TOOLS.map(([id]) => id), "profile.links"] as const;
export const feature: Feature = { on: { any: IDS }, pages: ["profile"], when: { near: COUNTS } };

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  // Roblox turns the avatar around in the header itself. In 2D, and where it has no model, ours is the only way
  const canvases = new Set<Element>(), on = () => TOOLS.filter(([id]) => ctx.get(id) && !(canvases.size && id === "profile.avatar3d")), once = (go: () => Promise<unknown>) => { if (opening) return; opening = true; void go().catch(oops).finally(() => { opening = false; }); };
  const open = (what: (typeof TOOLS)[number][2]) => once(async () => (await import("./windows"))[what](ctx, uid));
  const link = ([label, what]: (typeof WINDOWS | typeof LINKS)[number]) => ({ label, onPress: () => once(async () => (await import("./links"))[what](ctx, uid)) });
  let opening = false;
  const el = h("button", { type: "button", "data-rx": "explore" });
  const draw = () => {
    const only = on().length === 1 && !ctx.get("profile.links");
    el.replaceChildren(only ? on()[0]![1] : "Explore", ...only ? [] : [icon(iDown)]);
    el.style.display = on().length || ctx.get("profile.links") ? "" : "none"; // not `hidden`: Roblox's pill classes win from it
    if (only) el.removeAttribute("aria-haspopup"); else el.setAttribute("aria-haspopup", "menu");
  };
  el.addEventListener("click", (e) => {
    if (!real(e)) return;
    const now = on(), links = ctx.get("profile.links");
    if (now.length === 1 && !links) open(now[0]![2]);
    else void import("../../../ui/float.shared").then((f) => f.openMenu(el, { label: "Explore", items: [...now.map(([, label, what]) => ({ label, onPress: () => open(what) })), ...links ? [...WINDOWS.map(link), "line" as const, ...LINKS.map(link)] : []] })).catch(oops);
  });
  ctx.each(`.profile-platform-container canvas:not(${CONTENT} *)`, (c) => { canvases.add(c); draw(); return () => { canvases.delete(c); draw(); }; });
  draw(); ctx.watch(IDS, draw);
  await pill(ctx, el, 4);
};
