// A Favourite button under "Get" on the Creator Store, which has none of its own. Off by default. It asks first, and always tells what Roblox says now.
// Derived from RoValra (GPL-3.0) src/content/features/create.roblox.com/favoriteAsset.js @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { count, text } from "../../../core/lookups";
import { send } from "../../../core/messages";
import { read, whoIs } from "../../../core/net";
import { button, enter, mount } from "../../../ui";
import { iStar } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { asker } from "../ask";
import { economyOf } from "../data";
import { type FavoriteSaid, setFavorite } from "./messages";
import { storeAsset } from "./parse";

const ROW = '[data-testid="assetButtonsTestId"] > *', FAV = "https://catalog.roblox.com/v1/favorites";
export const feature: Feature = { on: "item.storeFavorite", pages: ["create"], when: { near: ROW } };
const WHY = { off: "This button is turned off in ROXTRA.", account: "Another account is signed in now. Reload the page.", rate: "Roblox says to slow down. Try again in a minute.", challenge: "Roblox wants a security check first. Nothing changed." };

/** null or an empty answer ({} from the core): not a favourite. An object: since when. Anything else is no answer. */
export function parseFavorite(v: unknown): boolean {
  if (v === null || (typeof v === "object" && !Object.keys(v).length)) return false;
  if (typeof v !== "object" || !("created" in v || "assetId" in v || "userId" in v)) throw new Error("not a favourite answer");
  return true;
}

export const start: Start = async (ctx) => {
  const id = storeAsset(ctx.page.path), me = id && await whoIs(ctx);
  if (!id || !me) return;
  const now = () => read(ctx, `${FAV}/users/${me}/assets/${id}/favorite`, { parse: parseFavorite, fresh: true, retry: false });
  const [was, total, name] = await Promise.all([now(), read(ctx, `${FAV}/assets/${id}/count`, { parse: count, maxAge: 0 }).catch(() => null), economyOf(asker(ctx), id).then((o) => text((o as { Name?: unknown }).Name))]);
  if (ctx.signal.aborted || !name) return;
  let on = was;
  const label = () => { const n = total === null ? null : Math.max(0, total + Number(on) - Number(was)); return `${on ? "Favourited" : "Favourite"}${n === null ? "" : ` · ${n.toLocaleString()}`}`; };
  const star = button({ label: label(), icon: iStar, kind: "quiet", size: "s", pressed: on, onPress: () => { void press(); } });
  const press = async () => {
    const want = !on;
    if (!await confirm({ title: want ? "Add to your favourites?" : "Remove from your favourites?", body: `${name} (asset ${id})`, confirm: want ? "Add" : "Remove" }) || ctx.signal.aborted) return;
    star.set({ busy: true });
    const r = await send(setFavorite, { id, on: want, as: me }).catch((): FavoriteSaid => ({ state: "unknown" })); // the worker may have stopped after sending
    let bad = "";
    if (r.state === "done") on = want;
    else if (r.state === "refused") bad = WHY[r.why as keyof typeof WHY] ?? "Roblox didn't save that. Nothing changed.";
    else try { on = await now(); if (on !== want) bad = "Roblox didn't confirm that, and still shows the old state."; } catch { bad = "Roblox didn't answer, so it may have worked. Reload the page to see."; }
    if (ctx.signal.aborted) return;
    star.set({ busy: false, pressed: on, label: label() });
    if (bad) toast({ text: bad, kind: "bad" });
  };
  const host = h("div", { "data-rx": "store-favorite", style: { display: "inline-block" } });
  mount(host, { signal: ctx.signal, closed: true }).box.append(star.el);
  ctx.place(host, { at: ROW });
  ctx.each("#rx-create-download", (row) => { row.append(host); }); // one row with Download, whoever comes first. Without it, place() keeps the spot above
  void enter(host, { from: "fade" });
};
