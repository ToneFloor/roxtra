// A Favorite button in the Creator Store. It changes the account: it always asks first, sends once, and says only what Roblox said.
import { h, type Feature, type Start } from "../../../core";
import { number } from "../../../core/format";
import { count, text } from "../../../core/lookups";
import { send } from "../../../core/messages";
import { read, whoIs } from "../../../core/net";
import { button, enter, mount } from "../../../ui";
import { iStar } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { asker } from "../ask";
import { economyOf } from "../data";
import { setFavorite, type FavoriteSaid } from "./messages";
import { storeAsset } from "./parse";

const BUTTONS = '[data-testid="assetButtonsTestId"] > *', FAVORITES = "https://catalog.roblox.com/v1/favorites";
/** Roblox says "no" with null or nothing. Anything else that is not a favorite is no answer. */
export function parseFavorite(v: unknown): boolean {
  if (v === null || v === undefined || v === "") return false;
  if (typeof v === "object" && !Array.isArray(v)) {
    if (!Object.keys(v).length) return false;
    if ("userId" in v && "assetId" in v) return true;
  }
  throw new Error("not a favorite");
}
type Refused = Extract<FavoriteSaid, { state: "refused" }>["why"];
const WHY: Partial<Record<Refused, string>> = { off: "This button is turned off in ROXTRA.", account: "Another account is logged in now. Reload the page.", rate: "Roblox is limiting requests. Try again in a moment. Nothing changed.", challenge: "Roblox wants a security check first. Nothing changed." };

export const feature: Feature = { on: "item.storeFavorite", pages: ["create"], when: { near: BUTTONS } };
export const start: Start = async (ctx) => {
  const id = storeAsset(ctx.page.path);
  if (!id) return;
  const me = await whoIs(ctx);
  if (!me) return;
  const now = (retry = true) => read(ctx, `${FAVORITES}/users/${me}/assets/${id}/favorite`, { parse: parseFavorite, fresh: true, ...(retry ? {} : { retry }) }); // never from memory
  const [facts, start, total] = await Promise.all([economyOf(asker(ctx), id), now(), read(ctx, `${FAVORITES}/assets/${id}/count`, { parse: count, fresh: true }).catch(() => null)]);
  const name = text((facts as { Name?: unknown }).Name);
  if (!name || ctx.signal.aborted) return;
  let on = start;
  // the number Roblox said at the start, moved by the user's own change
  const look = () => ({ label: `${on ? "Favorited" : "Favorite"}${total === null ? "" : ` · ${number(Math.max(0, total + Number(on) - Number(start)))}`}`, pressed: on });

  const press = async () => {
    const want = !on;
    const ask = want ? { title: "Add to your favorites?", body: `${name} (asset ${id})`, confirm: "Add" }
      : { title: "Remove this favorite?", body: [h("p", null, h("b", null, name)), h("p", null, "It is removed from your favorites on Roblox. You can add it again on its page.")], confirm: "Remove", danger: true }; // as in the inventory window
    if (!await confirm({ ...ask, signal: ctx.signal }) || ctx.signal.aborted) return;
    b.set({ busy: true });
    // no word from the worker is "unknown" too: it may have sent it and stopped. It is never sent again from here
    const said = await send(setFavorite, { id, on: want, as: me }).catch((): FavoriteSaid => ({ state: "unknown" }));
    let words = "";
    if (said.state === "done") on = want;
    else if (said.state === "refused") words = WHY[said.why] ?? "Roblox didn't save that. Nothing changed.";
    else try { on = await now(false); if (on !== want) words = "Roblox didn't confirm that, and still shows the old state."; } catch { words = "Roblox didn't answer, so it may have worked. Reload the page to see."; }
    if (ctx.signal.aborted) return;
    b.set({ busy: false, ...look() });
    if (words) toast({ text: words, kind: "bad" });
  };
  const b = button({ ...look(), icon: iStar, size: "s", kind: "quiet", onPress: () => press() }), host = h("div", { "data-rx": "store-favorite" });
  mount(host, { closed: true, css: ":host{display:inline-block}", signal: ctx.signal }).box.append(b.el);
  ctx.style(`${BUTTONS}+[data-rx=store-favorite]{margin:8px 0}`); // in Download's row it takes the space of that row
  ctx.place(host, { at: BUTTONS });
  void enter(host, { from: "fade" });
  ctx.each("#rx-create-download", (row) => { row.append(host); }); // one row with Download, whoever comes first. When that goes, place() puts it back
};
