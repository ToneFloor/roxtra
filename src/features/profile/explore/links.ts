// The quick links in "Explore" (profile.links). Nothing is asked: three pages to open and the ID for the clipboard.
import type { Ctx } from "../../../core";
import { copy } from "../copyid/copy";

const go = (path: string) => (_: Ctx, uid: number): void => { location.href = `/users/${uid}/${path}`; };
export const inventory = go("inventory"), favorites = go("favorites");
export const rolimons = async (_: Ctx, uid: number): Promise<void> => { window.open((await import("../../trades-money/public")).rolimonsPlayerLink(uid), "_blank", "noopener,noreferrer"); };
export const copyId = (ctx: Ctx, uid: number): Promise<void> => copy(ctx, { what: "ID", text: String(uid) });
