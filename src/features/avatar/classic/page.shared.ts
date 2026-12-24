// Roblox's own editor on /my/avatar, as seen by the tools around it.
import type { Ctx } from "../../../core";

/** The box with the items under the tabs. Roblox has it inside the tab row's box or, since 24 December 2026, beside it. */
export const ITEMS = ":is(.right-wrapper,.right-panel)>.tab-content";
/** A card in Roblox's grids and the thing it shows. */
export const THUMB = ".item-card-thumb[data-thumbnail-target-id]", CARD = "li.item-card, li.list-item, .item-card-container";
export const thumbOf = (card: Element): HTMLElement | null => card.querySelector<HTMLElement>(THUMB);
export const assetOf = (card: Element): number | null => {
  const t = thumbOf(card), id = Number(t?.dataset["thumbnailTargetId"]);
  return t && /^asset$/i.test(t.dataset["thumbnailType"] ?? "Asset") && Number.isSafeInteger(id) && id > 0 ? id : null;
};
const redrawButton = (): HTMLElement | null => document.querySelector<HTMLElement>(".redraw-avatar button, .redraw-avatar a")
  ?? [...document.querySelectorAll<HTMLElement>("button, a, [role=button]")].find((e) => e.textContent?.trim() === "Redraw") ?? null;
const STAGED = "#rx-aved-left";
/** The line under the preview that says "Redraw", or the staged editor's block right below it. Our blocks go after it. */
export const redrawLine = (): HTMLElement | null => document.querySelector<HTMLElement>(STAGED) ?? document.querySelector<HTMLElement>(".redraw-avatar") ?? redrawButton()?.parentElement ?? null;
/** Puts a block there. The staged editor's comes only with Roblox's answers and would push it down, so it waits for that one a moment. */
export const under = async (ctx: Ctx, el: HTMLElement): Promise<void> => { if (ctx.get("avatar.aved")) await ctx.find(STAGED, 5000); ctx.place(el, { at: redrawLine }); };
/** Roblox's own "Redraw", so its picture shows the new look. */
export const redraw = (): void => redrawButton()?.click();

/** Shows the ROXTRA panel. Set by the tab (tools/tab.feature.ts) while it is there. */
export const studio: { show: (() => void) | null } = { show: null };
/** Does the staged editor show a look that is not worn yet? Set while that editor is open. */
export const staged: { dirty: (() => boolean) | null } = { dirty: null };

// Roblox's editor changed the avatar: whoever shows a worn list reads it again.
const touchedBy = new Set<() => void>();
export function onTouched(ctx: Ctx, run: () => void): void { touchedBy.add(run); ctx.undo(() => touchedBy.delete(run)); }
export const touched = (): void => { for (const run of [...touchedBy]) run(); };
