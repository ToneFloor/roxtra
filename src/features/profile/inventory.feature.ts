// The closed Inventory line at the end of a profile. Its content loads when it is open and almost on screen: inventoryBody.feature.
import { h, type Feature, type Start } from "../../core";
import { box, outfitIn } from "./inventoryBox.shared";
import { CHEVRON, CONTENT, enter, HEADING, icon, pageCss, real } from "./page.shared";

// "now": the links from hover previews end in #rx-outfit-5, and Roblox rewrites that soon after
export const feature: Feature = { on: "profile.inventory", pages: ["profile"], when: "now" };

const KEY = "profileInventoryOpen";
const CSS = `
#rx-pinv{margin-top:24px}
#rx-pinv .rx-sec-head{display:flex;align-items:center;gap:4px;width:fit-content;min-height:32px;cursor:pointer}#rx-pinv h2{margin:0}
#rx-pinv .rx-pi-tg{display:grid;place-items:center;width:32px;height:32px;padding:0;border:0;border-radius:50%;background:none;color:var(--rx-text-strong);cursor:pointer;transition:background-color var(--rx-dur-1) var(--rx-ease)}
#rx-pinv .rx-sec-head:hover .rx-pi-tg{background:var(--rx-hover)}#rx-pinv .rx-pi-tg:focus-visible{outline:2px solid var(--rx-focus)}
#rx-pinv .rx-pi-tg svg{rotate:90deg;transition:rotate var(--rx-dur-2) var(--rx-ease)}#rx-pinv.rx-min .rx-pi-tg svg{rotate:0deg}
#rx-pinv-body{min-height:290px;margin-top:10px}#rx-pinv-body[hidden]{display:none!important}`;

export const start: Start = async (ctx) => {
  const link = outfitIn(location.hash), uid = ctx.page.id;
  box.link = link;
  const [host, stored] = await Promise.all([ctx.find(CONTENT), chrome.storage.local.get(KEY).catch(() => ({} as Record<string, unknown>))]);
  if (!host || !uid) return;
  pageCss(CSS);
  const chevron = h("button", { type: "button", class: "rx-pi-tg", "aria-controls": "rx-pinv-body", "aria-label": "Show inventory" }, icon(CHEVRON, 20));
  const head = h("div", { class: "rx-sec-head" }, h("h2", { class: HEADING }, "Inventory"), chevron), more = h("div");
  const body = h("div", { id: "rx-pinv-body" }), all = h("div", { id: "rx-pinv", class: "section" }, h("div", { style: { display: "flex" } }, head, more));
  let open = !!link || stored[KEY] === true;
  const mark = () => { all.classList.toggle("rx-min", !open); chevron.setAttribute("aria-expanded", String(open)); };
  mark();
  if (open) all.append(body); // the content waits for this element
  head.addEventListener("click", (e) => {
    if (!real(e)) return;
    open = !open; mark();
    if (box.fold) { if (open && !body.isConnected) all.append(body); box.fold(open); } // it may have been closed while its content loaded
    else if (open) { all.append(body); void enter(body, { from: "up" }); } else body.remove();
    void chrome.storage.local.set({ [KEY]: open }); // last: it throws in a tab from before an update
  });
  ctx.undo(() => { box.link = null; });
  ctx.place(all, { at: CONTENT, where: "last" });
  ctx.near(more, () => void import("./seeAll").then((m) => m.seeAll(ctx, uid, more), () => {}));
  if (link) all.scrollIntoView({ block: "start" }); // so that its content loads, which then keeps it here
};
