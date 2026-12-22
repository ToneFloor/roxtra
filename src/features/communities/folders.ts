// Folders and own order of the Communities list. No page, no storage.
// A number in `top` is a community, a string is a folder. Always true, on every load and every change (see clean):
//  - a community is in one place only;
//  - a community the user placed is never dropped because Roblox's list did not show it this time: rowsOf leaves it out, it stays saved;
//  - every folder is in `top` once.
import { isObj, obj, rows, str } from "./parse";

export const ORG_KEY = "rx.groups.org"; // per account
export const MAX_FOLDERS = 30, MAX_IDS = 3000, MAX_NAME = 40;
export type Folder = { readonly id: string; readonly name: string; readonly ids: readonly number[]; readonly open: boolean };
export type Org = { readonly v: 1; readonly top: readonly (number | string)[]; readonly folders: readonly Folder[] };
export const NONE: Org = { v: 1, top: [], folders: [] };

const isId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
export const cleanName = (v: unknown): string => str(v).replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME);

export function clean(raw: unknown): Org {
  const r = obj(raw), folders = new Map<string, Folder>(), used = new Set<number | string>(), top: (number | string)[] = [];
  let ids = 0;
  for (const f of Array.isArray(r["folders"]) ? r["folders"] : []) {
    if (!isObj(f) || folders.size >= MAX_FOLDERS) continue;
    const id = str(f["id"]), name = cleanName(f["name"]);
    if (/^[\w-]{1,24}$/.test(id) && name && !folders.has(id)) folders.set(id, { id, name, ids: Array.isArray(f["ids"]) ? f["ids"].filter(isId) : [], open: f["open"] !== false });
  }
  const take = (id: number) => !used.has(id) && ids < MAX_IDS && !!used.add(id) && !!++ids;
  for (const t of Array.isArray(r["top"]) ? r["top"] : []) if (typeof t === "string" ? folders.has(t) && !used.has(t) && used.add(t) : isId(t) && take(t)) top.push(t as number | string);
  const list = [...folders.values()].map((f) => ({ ...f, ids: f.ids.filter(take) }));
  for (const f of list) if (!used.has(f.id)) top.push(f.id); // a folder that fell out comes back at the end
  return { v: 1, top, folders: list };
}

export type Row = { readonly kind: "folder"; readonly folder: Folder; readonly count: number } | { readonly kind: "item"; readonly id: number; readonly folder: string | null };
/** What to draw for the communities Roblox lists now, in its order: each one exactly once, never placed ones at the end. */
export function rowsOf(org: Org, current: readonly number[]): Row[] {
  const here = new Set(current), out: Row[] = [], byId = new Map(org.folders.map((f) => [f.id, f]));
  const item = (id: number, folder: string | null) => { if (here.delete(id)) out.push({ kind: "item", id, folder }); };
  for (const t of org.top) {
    if (typeof t === "number") { item(t, null); continue; }
    const f = byId.get(t);
    if (!f) continue;
    out.push({ kind: "folder", folder: f, count: f.ids.filter((id) => here.has(id)).length });
    for (const id of f.ids) item(id, f.id);
  }
  for (const id of current) item(id, null);
  return out;
}

const placed = (org: Org) => new Set([...org.top, ...org.folders.flatMap((f) => f.ids)]);
/** Writes down Roblox's order for communities nobody placed yet, so "before 12" finds 12. */
const adopt = (org: Org, current: readonly number[]): Org => { const have = placed(org), add = current.filter((id) => !have.has(id)); return add.length ? clean({ ...org, top: [...org.top, ...add] }) : org; };
const insert = <T>(list: readonly T[], x: T, before: unknown): T[] => { const at = before == null ? -1 : list.indexOf(before as T); return at < 0 ? [...list, x] : [...list.slice(0, at), x, ...list.slice(at)]; };

/** folder null: the top level. before: a community, or a folder at the top level; nothing: the end. */
export type Dest = { readonly folder: string | null; readonly before?: number | string | null };
export function placeItem(from: Org, id: number, dest: Dest, current: readonly number[] = []): Org {
  if (!isId(id) || dest.before === id) return from;
  const org = adopt(from, current), into = org.folders.some((f) => f.id === dest.folder) ? dest.folder : null, top = org.top.filter((t) => t !== id);
  return clean({ v: 1, top: into === null ? insert<number | string>(top, id, dest.before) : top,
    folders: org.folders.map((f) => { const ids = f.ids.filter((x) => x !== id); return { ...f, ids: f.id === into ? insert<number>(ids, id, dest.before) : ids }; }) });
}
export function placeFolder(from: Org, folder: string, before: number | string | null, current: readonly number[] = []): Org {
  if (!from.folders.some((f) => f.id === folder) || before === folder) return from;
  const org = adopt(from, current);
  return clean({ ...org, top: insert(org.top.filter((t) => t !== folder), folder, before) });
}
export function addFolder(org: Org, name: string, id: string): Org {
  const n = cleanName(name);
  return n && org.folders.length < MAX_FOLDERS && !org.folders.some((f) => f.id === id) ? clean({ v: 1, top: [...org.top, id], folders: [...org.folders, { id, name: n, ids: [], open: true }] }) : org;
}
const edit = (org: Org, id: string, patch: (f: Folder) => Partial<Folder>): Org => clean({ ...org, folders: org.folders.map((f) => (f.id === id ? { ...f, ...patch(f) } : f)) });
export const renameFolder = (org: Org, id: string, name: string): Org => { const n = cleanName(name); return n ? edit(org, id, () => ({ name: n })) : org; };
export const toggleFolder = (org: Org, id: string): Org => edit(org, id, (f) => ({ open: !f.open }));
/** Its communities stay, where the folder was. */
export function removeFolder(org: Org, id: string): Org {
  const f = org.folders.find((x) => x.id === id);
  return f ? clean({ v: 1, top: org.top.flatMap<number | string>((t) => (t === id ? f.ids : [t])), folders: org.folders.filter((x) => x.id !== id) }) : org;
}
/** Undo of removeFolder: the folder again, with its communities that are still at the top level. */
export function restoreFolder(org: Org, f: Folder): Org {
  if (org.folders.length >= MAX_FOLDERS || org.folders.some((x) => x.id === f.id)) return org;
  const back = f.ids.filter((id) => org.top.includes(id)), at = back.length ? org.top.indexOf(back[0]!) : org.top.length, rest = (l: Org["top"]) => l.filter((t) => typeof t === "string" || !back.includes(t));
  return clean({ v: 1, top: [...rest(org.top.slice(0, at)), f.id, ...rest(org.top.slice(at))], folders: [...org.folders, { ...f, ids: back }] });
}
export function newFolderId(org: Org, random: () => number = Math.random): string {
  for (;;) { const id = "f" + Math.floor(random() * 36 ** 6).toString(36); if (!org.folders.some((f) => f.id === id)) return id; }
}

export type Pending = { readonly id: number; readonly name: string };
/** Join requests waiting for an answer. Guess: { data: [{ id, name }] }, or with the community under `group`. */
export function parsePending(raw: unknown): Pending[] {
  const out = new Map<number, Pending>();
  for (const r of rows(Array.isArray(raw) ? { data: raw } : raw)) {
    const g = isObj(r["group"]) ? r["group"] : r, id = r["id"] ?? g["id"], name = (str(r["name"]) || str(g["name"])).trim().slice(0, 100);
    if (isId(id) && !out.has(id)) out.set(id, { id, name: name || `Community ${id}` });
  }
  return [...out.values()];
}
