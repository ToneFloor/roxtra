// What "Explore" has besides our own four windows (profile.links): the inventory and the favorites, also as windows, a page of Rolimons and the ID.
import type { Ctx } from "../../../core";
import { copy } from "../../../ui/toast.shared";
import { openInventory, rolimonsPlayerLink } from "../../trades-money/public";

export const inventory = (ctx: Ctx, uid: number): Promise<unknown> => openInventory(ctx, { uid, mode: "inventory", title: "Inventory", first: 8 }); // hats: many people have no Limiteds, and an empty list first says nothing
export const favorites = (ctx: Ctx, uid: number): Promise<unknown> => openInventory(ctx, { uid, mode: "favorites", title: "Favorites" });
export const rolimons = (_: Ctx, uid: number): void => { window.open(rolimonsPlayerLink(uid), "_blank", "noopener,noreferrer"); };
export const copyId = async (_: Ctx, uid: number): Promise<void> => { await copy(String(uid)); };
