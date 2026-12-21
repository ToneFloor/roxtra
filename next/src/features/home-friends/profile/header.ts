// Roblox's profile header, and the question every action on this page asks again: still the same person, still the same account?
import type { Ctx } from "../../../core";
import { person } from "../../../core/lookups";
import { freshViewer } from "../../../core/net";
import { fullName } from "../data/api.shared";
import { normalizeLabel } from "./labels";

export const HEADER = ".user-profile-header,.profile-header-overlay";
export const BUTTONS = "button,a,li,[role=menuitem],[role=button]";
export const labelOf = (el: Element): string => normalizeLabel(el.textContent);
/** Whose profile this is, from the address and nothing else. */
export const target = (): number | null => { const n = Number(/\/users\/(\d{1,15})\/profile(?:[/?#]|$)/i.exec(location.pathname)?.[1]); return Number.isSafeInteger(n) && n > 0 ? n : null; };
/** The name for a confirm window: from Roblox for this id, never from the page. Without one the id is shown. */
export const nameOf = async (ctx: Pick<Ctx, "signal">, user: number): Promise<string> => fullName(await person(ctx, user).catch(() => null), user);
export const sameAccount = async (ctx: Pick<Ctx, "signal">, me: number): Promise<boolean> => (await freshViewer(ctx).catch(() => null)) === me;
