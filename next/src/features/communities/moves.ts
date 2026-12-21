// Dragging and the keyboard in the Communities list: which change a drop or a key press means. No page: the caller knows what was hit.
import { placeFolder, placeItem, type Org } from "./folders";
import type { Placed } from "./list";

export type Held = { readonly kind: "item"; readonly id: number } | { readonly kind: "folder"; readonly id: string };
export type Target = Held | { readonly kind: "add" };
export type Move = { readonly mode: "before" | "after" | "into"; /** Done on what is stored at that moment, so another tab's change is kept. */ apply(org: Org): Org };
type Item = Extract<Placed, { kind: "item" }>;

const drawn = (rows: readonly Placed[]) => rows.flatMap((r) => (r.kind === "item" && !r.pinned ? [r.id] : [])); // in the order on screen, so rows nobody placed yet have a place too
const find = (rows: readonly Placed[], id: number) => rows.findIndex((r) => r.kind === "item" && r.id === id);

/** Drop `held` on a row, on its upper or lower half. null: nothing would happen there. */
export function dropOn(rows: readonly Placed[], held: Held, on: Target, upper: boolean): Move | null {
  const now = drawn(rows), item = (mode: Move["mode"], id: number, folder: string | null, before?: number | string | null): Move => ({ mode, apply: (o) => placeItem(o, id, { folder, before }, now) });
  const folder = (mode: Move["mode"], id: string, before: number | string | null): Move => ({ mode, apply: (o) => placeFolder(o, id, before, now) });
  if (on.kind !== "add" && on.kind === held.kind && on.id === held.id) return null;
  if (on.kind === "add") return held.kind === "item" ? item("into", held.id, null) : folder("into", held.id, null); // the end of the list
  if (on.kind === "folder") return held.kind === "item" ? item("into", held.id, on.id) : folder("before", held.id, on.id);
  const at = find(rows, on.id), me = rows[at] as Item | undefined;
  if (!me || me.pinned) return null; // pins stay on top in their own order
  if (held.kind === "folder") return me.folder === held.id ? null : folder("before", held.id, me.folder ?? me.id);
  if (upper) return item("before", held.id, me.folder, me.id);
  const next = rows[at + 1];
  return item("after", held.id, me.folder, !next ? null : next.kind === "folder" ? (me.folder ? null : next.folder.id) : next.folder === me.folder ? next.id : null);
}

/** One place up or down within its level: its folder, or the top level. */
export function step(rows: readonly Placed[], held: Held, up: boolean): Move | null {
  const me = held.kind === "item" ? rows[find(rows, held.id)] as Item | undefined : null;
  if (held.kind === "item" && (!me || me.pinned)) return null;
  const inside = me?.folder ?? null;
  const level = rows.flatMap((r): (number | string)[] => (r.kind === "folder" ? (inside ? [] : [r.folder.id]) : !r.pinned && r.folder === inside ? [r.id] : []));
  const at = level.indexOf(held.id), to = at + (up ? -1 : 1), now = drawn(rows);
  if (at < 0 || to < 0 || to >= level.length) return null;
  const before = up ? level[to]! : level[to + 1] ?? null;
  return { mode: up ? "before" : "after", apply: (o) => (held.kind === "item" ? placeItem(o, held.id, { folder: inside, before }, now) : placeFolder(o, held.id, before, now)) };
}
