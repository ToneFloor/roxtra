// The rules of the 3D view on item pages, without the page.
import { isDrawing } from "../../core/again";

export type Mode = "me" | "item";
/** "mannequin" is what an old version stored for "item". */
export const modeOf = (setting: string): Mode => (setting === "item" || setting === "mannequin" ? "item" : "me");
/** T-shirt, shirt, pants, face: flat pictures, so they need a body even by themselves. */
export const needsBody = (type: number): boolean => [2, 11, 12, 18].includes(type);
/** Roblox's answer about a 3D model: its address, "wait" while it is being built, null when there is none. */
export function parseModelState(json: unknown): string | "wait" | null {
  const r = json as { state?: unknown; imageUrl?: unknown } | null;
  return isDrawing(r?.state) ? "wait" : r?.state === "Completed" && typeof r.imageUrl === "string" && r.imageUrl ? r.imageUrl : null;
}
/** The outfit inside a bundle. */
export function outfitIn(json: unknown): number | null {
  const items = (json as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) throw new Error("not a bundle");
  const id = items.find((i: { type?: unknown } | null) => i?.type === "UserOutfit")?.id;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
}

export type Stage = { end(gently: boolean): void };
/** One picture is shown while at most one other is built. However fast someone switches, the shown one stays until the newest is ready. */
export function stages() {
  let shown: Stage | null = null, next: Stage | null = null;
  return {
    shown: () => shown !== null,
    build(s: Stage): void { next?.end(false); next = s; },
    /** false: something newer took its place. */
    ready(s: Stage): boolean { if (s === shown) return true; if (s !== next) return false; shown?.end(true); shown = s; next = null; return true; },
    stopBuilding(): void { next?.end(false); next = null; },
    close(gently: boolean): void { next?.end(false); shown?.end(gently); next = shown = null; },
  };
}
