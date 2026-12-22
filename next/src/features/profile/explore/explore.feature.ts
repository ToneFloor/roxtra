// "Explore" beside the friend counts: the avatar in 3D and as a picture, passes, hidden experiences. One button for four settings; with one of them on it
// is that one. Nothing is loaded or asked before a press.
import { h, type Feature, type Start } from "../../../core";
import { iDown } from "../../../ui/icons";
import { COUNTS, icon, pill, real } from "../page.shared";

const TOOLS = [["profile.avatar3d", "3D avatar", "avatar3d"], ["profile.avatarDownload", "Save avatar picture", "savePicture"], ["profile.passes", "Passes for sale", "passes"], ["profile.hiddenGames", "Hidden experiences", "hidden"]] as const;
const IDS = TOOLS.map(([id]) => id);
export const feature: Feature = { on: { any: IDS }, pages: ["profile"], when: { near: COUNTS } };

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  const on = () => TOOLS.filter(([id]) => ctx.get(id)), open = (what: (typeof TOOLS)[number][2]) => void import("./windows").then((m) => m[what](ctx, uid), () => {});
  const el = h("button", { type: "button", "data-rx": "explore" });
  const draw = () => {
    const only = on().length === 1;
    el.replaceChildren(only ? on()[0]![1] : "Explore", ...only ? [] : [icon(iDown)]);
    if (only) el.removeAttribute("aria-haspopup"); else el.setAttribute("aria-haspopup", "menu");
  };
  el.addEventListener("click", (e) => {
    if (!real(e)) return;
    const now = on();
    if (now.length === 1) open(now[0]![2]);
    else void import("../../../ui/float.shared").then((f) => f.openMenu(el, { label: "Explore", items: now.map(([, label, what]) => ({ label, onPress: () => open(what) })) }), () => {});
  });
  draw(); ctx.watch(IDS, draw);
  await pill(ctx, el, 4);
};
