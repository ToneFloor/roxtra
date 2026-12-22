// "View outfits" by Currently Wearing and in the profile's "..." menu. A button of our own only: nothing is asked until it is pressed.
import { h, type Feature, type Start } from "../../../core";
import { button, enter, mount, oops, real } from "../../../ui";

export const feature: Feature = { on: "profile.viewOutfits", pages: ["profile"], when: { near: "#user-profile-header-contextual-menu-button,.profile-currently-wearing" } };

export const start: Start = async (ctx) => {
  const uid = ctx.page.id;
  if (!uid) return;
  let win: { close(): void } | null = null;
  const open = async () => {
    const [{ openDialog }, { outfitsPanel }, { openCopy }] = await Promise.all([import("../../../ui/window.shared"), import("../public"), import("../../profile/public")]);
    if (win || ctx.signal.aborted) return;
    const box = h("div", { "data-rx": "outfits-dialog", style: { minHeight: "360px" } }), d = openDialog({ title: "Outfits", size: "l", body: box });
    win = d;
    void d.closed.then(() => { win = null; });
    await outfitsPanel(ctx, box, { userId: uid, prices: () => ctx.get("profile.prices"), ...(ctx.get("profile.copyOutfit") ? { onCopy: (outfit: number) => { d.close(); void openCopy(ctx, { uid, outfit }).catch(oops); } } : {}) });
  };
  ctx.undo(() => win?.close());
  const go = () => void open().catch((e: unknown) => { win?.close(); oops(e); }), press = (e: Event) => { if (real(e)) go(); };

  // Roblox's menu exists only while it is open
  ctx.on(document, "click", (e) => {
    if (!(e.target as Element | null)?.closest?.("#user-profile-header-contextual-menu-button")) return;
    void ctx.find('[role="menu"] [role="menuitem"]', 2000).then((first) => {
      if (!first?.parentElement || first.parentElement.querySelector("[data-rx=vo-item]")) return;
      const item = h("button", { type: "button", role: "menuitem", class: first.className, "data-rx": "vo-item", tabindex: "-1", style: { width: "100%" } }, "View outfits");
      item.addEventListener("click", (c) => { press(c); document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); }); // Roblox closes its menu
      first.parentElement.append(item);
    });
  }, { capture: true });

  const own = ctx.get("profile.wearing"), spot = own ? "#rx-wear .rx-wr-acts" : ".profile-currently-wearing h2";
  if (!await ctx.find(spot, 3_600_000)) return; // it comes when somebody scrolls there
  if (!own && ctx.get("profile.copyOutfit")) await ctx.find("[data-rx=copy-outfit]", 2000); // both go right after the heading: the last one put there comes first
  if (ctx.signal.aborted) return;
  const b = h("span", { "data-rx": "view-outfits", style: "display:inline-block;vertical-align:middle" });
  mount(b, { signal: ctx.signal }).box.append(button({ label: "View outfits", kind: "quiet", size: "s", onPress: go }).el);
  ctx.place(b, { at: spot, where: own ? "first" : "after" });
  void enter(b, { from: "fade" });
};
