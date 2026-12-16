// Local folders and drag order for the Communities list (option `groups.folders`). Pure logic (no DOM, no network, no chrome.*),
// unit tested in test/unit/groupfolders.test.mjs. Saved per account (see content/groupextras.ts, base key K_ORG).
//
// Model: `top` is the top-level order. A number is a community id, a string is a folder id. Each folder keeps its own ordered `ids`.
// Invariants (normalizeOrg enforces them on every load and every change):
//   - a community id appears at most once in the whole object (top + all folders): never duplicated;
//   - an id the user put somewhere is NEVER dropped just because Roblox's list did not show it this time (a list that is still loading
//     or paginated must not erase the folders): layoutOf hides unseen ids, it does not delete them;
//   - every folder is listed exactly once in `top`.
// layoutOf then guarantees the other half: every community Roblox shows appears exactly once in what is drawn.

export const K_ORG = "rx.groups.org";           // per-account base key (userScope adds "@<userId>")
export const MAX_FOLDERS = 30;
export const MAX_TRACKED = 3000;                // total community ids remembered (a sanity cap, far above any real account)
export const MAX_NAME = 40;

export type Folder = { id: string; name: string; ids: number[]; open: boolean };
export type Org = { v: 1; top: (number | string)[]; folders: Folder[] };

export const emptyOrg = (): Org => ({ v: 1, top: [], folders: [] });

const posInt = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null);
export const cleanFolderName = (v: unknown): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME) : "");

/** Any stored value -> a valid Org. Junk is dropped; a duplicate id keeps its first place (top order, then folders in order). */
export function normalizeOrg(raw: unknown): Org {
  const r = (raw && typeof raw === "object" ? raw : {}) as { top?: unknown; folders?: unknown };
  const folders: Folder[] = [];
  const seenFolder = new Set<string>();
  for (const f of Array.isArray(r.folders) ? r.folders : []) {
    const fo = f as Partial<Folder> | null;
    const id = typeof fo?.id === "string" && /^[\w-]{1,24}$/.test(fo.id) ? fo.id : "";
    const name = cleanFolderName(fo?.name);
    if (!id || !name || seenFolder.has(id) || folders.length >= MAX_FOLDERS) continue;
    seenFolder.add(id);
    folders.push({ id, name, ids: Array.isArray(fo?.ids) ? (fo!.ids as unknown[]).map(posInt).filter((x): x is number => x !== null) : [], open: fo?.open !== false });
  }
  const top: (number | string)[] = [];
  const used = new Set<number>(), usedFolders = new Set<string>();
  let tracked = 0;
  const take = (id: number) => { if (used.has(id) || tracked >= MAX_TRACKED) return false; used.add(id); tracked++; return true; };
  for (const t of Array.isArray(r.top) ? r.top : []) {
    if (typeof t === "string") { if (seenFolder.has(t) && !usedFolders.has(t)) { usedFolders.add(t); top.push(t); } }
    else { const id = posInt(t); if (id !== null && take(id)) top.push(id); }
  }
  for (const f of folders) {
    f.ids = f.ids.filter(take);
    if (!usedFolders.has(f.id)) { usedFolders.add(f.id); top.push(f.id); }   // a folder that fell out of `top` comes back at the end
  }
  return { v: 1, top, folders };
}

export type Row = { kind: "folder"; folder: Folder; count: number } | { kind: "item"; id: number; folder: string | null };

/**
 * What to draw for the communities Roblox currently lists (`current`, in Roblox's own order).
 * Every id in `current` appears exactly once (ids the user never placed go to the end of the top level, in Roblox's order);
 * ids not in `current` are not drawn but stay in `org`. Items of a closed folder are still returned (the caller hides them).
 */
export function layoutOf(org: Org, current: number[]): Row[] {
  const here = new Set(current);
  const placed = new Set<number>();
  const byId = new Map(org.folders.map((f) => [f.id, f]));
  const rows: Row[] = [];
  const itemRow = (id: number, folder: string | null) => { if (here.has(id) && !placed.has(id)) { placed.add(id); rows.push({ kind: "item", id, folder }); } };
  for (const t of org.top) {
    if (typeof t === "number") { itemRow(t, null); continue; }
    const f = byId.get(t);
    if (!f) continue;
    const inside = f.ids.filter((id) => here.has(id) && !placed.has(id));
    rows.push({ kind: "folder", folder: f, count: inside.length });
    for (const id of inside) itemRow(id, f.id);
  }
  for (const id of current) itemRow(id, null);
  return rows;
}

/** Writes down the order Roblox's list is drawn in right now: communities the user never placed join the end of `top`, as layoutOf draws them.
 *  Needed before a drop, so "before community 12" finds 12 even when 12 was never moved. */
export function adopt(org: Org, current: number[]): Org {
  const have = new Set(allIds(org));
  const add = current.filter((id) => !have.has(id));
  return add.length ? normalizeOrg({ ...org, top: [...org.top, ...add] }) : org;
}
const allIds = (org: Org): number[] => [...org.top.filter((t): t is number => typeof t === "number"), ...org.folders.flatMap((f) => f.ids)];

/** Where to put a community: into `folder` (null = top level), before `before` (a community id, or at top level a folder id); null = at the end. */
export type Dest = { folder: string | null; before?: number | string | null };

/** Moves one community. Returns a new Org; the id ends up exactly once. Unknown folder -> top level end. Moving it before itself changes nothing. */
export function placeItem(org0: Org, id: number, dest: Dest, current: number[] = []): Org {
  if (posInt(id) === null || dest.before === id) return org0;
  const org = adopt(org0, current);
  const top = org.top.filter((t) => t !== id);
  const folders = org.folders.map((f) => ({ ...f, ids: f.ids.filter((x) => x !== id) }));
  const target = dest.folder === null ? null : folders.find((f) => f.id === dest.folder) ?? null;
  const list: (number | string)[] = target ? target.ids : top;
  const at = dest.before == null ? -1 : list.indexOf(dest.before);
  if (at < 0) list.push(id); else list.splice(at, 0, id);
  return normalizeOrg({ v: 1, top, folders });
}

/** Moves a folder row before another top-level entry (community id or folder id); null = to the end. */
export function placeFolder(org0: Org, folderId: string, before: number | string | null, current: number[] = []): Org {
  if (!org0.folders.some((f) => f.id === folderId) || before === folderId) return org0;
  const org = adopt(org0, current);
  const top = org.top.filter((t) => t !== folderId);
  const at = before == null ? -1 : top.indexOf(before);
  if (at < 0) top.push(folderId); else top.splice(at, 0, folderId);
  return normalizeOrg({ ...org, top });
}

export function addFolder(org: Org, name: string, id: string): Org {
  const n = cleanFolderName(name);
  if (!n || org.folders.length >= MAX_FOLDERS || org.folders.some((f) => f.id === id)) return org;
  return normalizeOrg({ v: 1, top: [...org.top, id], folders: [...org.folders, { id, name: n, ids: [], open: true }] });
}
export function renameFolder(org: Org, id: string, name: string): Org {
  const n = cleanFolderName(name);
  return n ? normalizeOrg({ ...org, folders: org.folders.map((f) => (f.id === id ? { ...f, name: n } : f)) }) : org;
}
export const toggleFolder = (org: Org, id: string): Org => normalizeOrg({ ...org, folders: org.folders.map((f) => (f.id === id ? { ...f, open: !f.open } : f)) });
/** Deleting a folder never deletes communities: they move to the top level, where the folder was. */
export function removeFolder(org: Org, id: string): Org {
  const f = org.folders.find((x) => x.id === id);
  if (!f) return org;
  const top = org.top.flatMap((t) => (t === id ? f.ids : [t]));
  return normalizeOrg({ v: 1, top, folders: org.folders.filter((x) => x.id !== id) });
}

/** A short unique folder id (not a secret; only has to differ from the ones in `org`). */
export function newFolderId(org: Org, rnd: () => number = Math.random): string {
  for (;;) {
    const id = "f" + Math.floor(rnd() * 36 ** 6).toString(36);
    if (!org.folders.some((f) => f.id === id)) return id;
  }
}

/** True when the user has no folders and no custom order: nothing to apply to Roblox's list. */
export const isDefaultOrg = (org: Org): boolean => org.folders.length === 0 && org.top.length === 0;

// ── pending join requests (groups.roblox.com/v1/user/groups/pending) ────────────────────────────
export type Pending = { id: number; name: string };
/** Reads the reply defensively (Guess: `{ data: [{ id, name }] }`, maybe with the community under `group`). Duplicates and rows without an id are dropped. */
export function parsePending(raw: unknown): Pending[] {
  const rows = Array.isArray(raw) ? raw : Array.isArray((raw as { data?: unknown } | null)?.data) ? (raw as { data: unknown[] }).data : [];
  const out: Pending[] = [], seen = new Set<number>();
  for (const r of rows as { id?: unknown; name?: unknown; group?: { id?: unknown; name?: unknown } }[]) {
    const id = posInt(r?.id ?? r?.group?.id);
    const name = typeof (r?.name ?? r?.group?.name) === "string" ? String(r?.name ?? r?.group?.name).trim().slice(0, 100) : "";
    if (id !== null && !seen.has(id)) { seen.add(id); out.push({ id, name: name || `Community ${id}` }); }
  }
  return out;
}
