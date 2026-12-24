// One save as Roblox's editor made it, corrected to the list the user meant. Only computes: stacker.ts knows what is worn and when to ask.
import { LAYER_ORDER } from "./diff";
import { applyLayerMeta, gridCaps, isAccessory, isLayered, isStackType } from "./plan";
import { isObj, type Rules } from "./types";

/** One entry of a list, with whatever other fields it came with. */
export type Item = { id: number; meta?: unknown };

/** The totals of accessories and of layered clothes, from the raw answer of avatar-rules. */
export function caps(rules: unknown): [number, number] {
  const c = gridCaps(isObj(rules) ? rules as Rules : null);
  return [c.accessories, c.layered];
}
export function typeIn(entry: unknown): number | undefined {
  if (!isObj(entry)) return undefined;
  const t = isObj(entry.assetType) ? entry.assetType.id : undefined;
  return typeof t === "number" ? t : typeof entry.assetTypeId === "number" ? entry.assetTypeId : undefined;
}
const orderIn = (a?: Item): number | undefined => isObj(a?.meta) && typeof a.meta.order === "number" ? a.meta.order : undefined;

/** An entry for an item that the editor left out: with the layer that Roblox wants for its kind. */
function bare(id: number, type: number): Item {
  const [a] = applyLayerMeta([{ id, name: "", assetType: { id: type, name: "" } }]);
  return a?.meta ? { id, meta: a.meta } : { id };
}

/** The list to send instead; null: Roblox's own is right. `believed`: what the editor took for worn before this save. `pressed`: the card just pressed, 0 for none. `earlier`: the cards pressed before it since the last save. `read`: what the editor itself read as worn since then. */
export function merge(worn: Item[], believed: number[], request: Item[], typeOf: (id: number) => number | undefined, cap: [number, number] = [10, 10], pressed = 0, earlier: readonly number[] = [], read: readonly number[] = []): Item[] | null {
  const asked = new Map(request.map((a) => [a.id, a])), on = new Set(worn.map((a) => a.id)), known = new Set(believed), dropped = new Set(believed.filter((id) => !asked.has(id)));
  const stacks = (id: number) => isStackType(typeOf(id) ?? -1), fresh = [...asked.keys()].filter((id) => !known.has(id));

  // what did the user do?
  let add: number[] = [], off: number[] = [];
  if (pressed && (on.has(pressed) || asked.has(pressed) || known.has(pressed))) {
    const come = fresh.filter((id) => id !== pressed && !on.has(id) && earlier.includes(id)), stray = fresh.filter((id) => id !== pressed && !earlier.includes(id)); // stray: nobody pressed it. The editor read it while it was worn, and it came off since
    if (stray.filter((id) => !on.has(id) && !read.includes(id)).length > 1) return null; // the editor has them from nowhere: an outfit, not this press
    const odd = (id: number) => (earlier.filter((x) => x === id).length + Number(id === pressed)) % 2 === 1; // pressed twice: back to what it was
    // Of the earlier ones only what the editor turned over as well. With something new, another one missing that nobody pressed means a swap or a cut: then the last press wins
    const swap = (come.length > 0 || !on.has(pressed)) && [...dropped].some((id) => stacks(id) && id !== pressed && !earlier.includes(id));
    off = swap ? [] : earlier.filter((id) => id !== pressed && on.has(id) && odd(id) && known.has(id) !== asked.has(id));
    if (on.has(pressed)) { if (odd(pressed)) off.push(pressed); } // the last one also when the editor still sends it
    else if (asked.has(pressed)) add = [pressed];
    else { // the editor took it for worn and takes it off, its check mark said it is not: the user wants it on
      if (typeOf(pressed) !== undefined) add = [pressed]; // of an unknown kind it could make Roblox refuse the whole list
      for (const id of dropped) if (!come.length || stacks(id)) dropped.delete(id); // what else is missing is no swap, but the new one can have a place of its own
    }
    add.push(...come);
    // what a stray one pushed out of the editor's list was not taken off by the user either
    if (stray.length) for (const id of dropped) if (!stacks(id) && !earlier.includes(id) && (add.every(stacks) || stray.some((x) => typeOf(x) === typeOf(id)))) dropped.delete(id);
  } else {
    if (fresh.length > 1) return null; // an outfit or a bundle
    if (fresh.length) { if (on.has(fresh[0]!)) off = fresh; else add = fresh; }
    else {
      const stacked = [...dropped].filter(stacks);
      off = [...dropped].filter((id) => !stacks(id) || stacked.length === 1); // two or more: the editor only cut its list
    }
  }

  let list = worn.filter((a) => !off.includes(a.id));
  const put: number[] = [], groupOf = (id: number) => [isAccessory, isLayered].findIndex((is) => is(typeOf(id) ?? -1));
  for (const id of add) {
    const type = typeOf(id), group = groupOf(id);
    let victim = 0;
    if (group >= 0) {
      const mates = [...list.map((a) => a.id), ...put].filter((x) => groupOf(x) === group);
      if (mates.length >= cap[group]!) { // full: one the editor left out makes room, of the same type if it can be. The newest is in front, so the last one is worn longest
        const loose = mates.filter((x) => dropped.has(x));
        victim = loose.filter((x) => typeOf(x) === type).at(-1) ?? loose.at(-1) ?? 0;
        if (!victim) continue; // no room: nothing changes
      }
    } else if (put.some((x) => !asked.has(x) && typeOf(x) === type)) continue; // one place, and the pressed one has it. Two that the editor sends together fit
    // One of its type that the editor keeps itself stays: makeup has six places.
    list = list.filter((a) => a.id !== victim && (stacks(a.id) || !dropped.has(a.id) && (group >= 0 || typeOf(a.id) !== type || asked.has(a.id))));
    put.unshift(id);
  }

  const fields = new Set(request.flatMap((a) => Object.keys(a)));
  const out = list.map((a): Item => asked.get(a.id) ?? { ...Object.fromEntries(Object.entries(a).filter(([k]) => fields.has(k))), id: a.id, ...(a.meta != null ? { meta: a.meta } : {}) });
  for (const id of put) { // the pressed one last: in front, and outermost
    let entry = asked.get(id) ?? bare(id, typeOf(id)!);
    const layers = isLayered(typeOf(id) ?? -1) ? list.flatMap((a, i) => { const t = typeOf(a.id) ?? -1; return isLayered(t) ? [orderIn(out[i]) ?? orderIn(a) ?? LAYER_ORDER[t] ?? 0] : []; }) : [];
    const top = Math.max(...layers); // the editor counted from an old list
    if (layers.length && isObj(entry.meta) && !((orderIn(entry) ?? -Infinity) > top)) entry = { ...entry, meta: { ...entry.meta, order: top + 1 } };
    list.unshift(entry); out.unshift(entry);
  }
  return out.length === request.length && out.every((a) => asked.get(a.id) === a) ? null : out;
}
