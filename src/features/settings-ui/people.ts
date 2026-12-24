// Whose data is on this computer: the accounts with stored keys that start with `prefix`, and their names. For ROXTRA's own pages.
import { person } from "../../core/lookups";
import { freshViewer, type Life } from "../../core/net";
import { readKeys, unscoped, update } from "../../core/store";
import type { Person } from "./public";

const NAMES = "rx.us.names"; // { "<id>": { n, u } }, a cache of public names that 0.8.0 keeps too
export type Accounts = { readonly ids: readonly number[]; readonly names: Record<string, Person>; /** null: nobody. undefined: Roblox did not say. */ readonly signedIn: number | null | undefined; /** The names again, with those that had to be asked for: no list waits for them. */ readonly later: Promise<Record<string, Person>> };

const clean = (v: unknown): Record<string, Person> => Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).flatMap(([id, x]) => /^\d{1,15}$/.test(id) && typeof x?.n === "string" ? [[id, { n: x.n.slice(0, 60), u: typeof x.u === "string" ? x.u.slice(0, 40) : "" }]] : []));

export async function accountsWithData(life: Life, prefix: string): Promise<Accounts> {
  const area = chrome.storage.local;
  const [keys, have, signedIn] = await Promise.all([
    area.getKeys ? area.getKeys() : area.get(null).then(Object.keys) as Promise<string[]>,
    readKeys([NAMES]).then((g) => clean(g[NAMES])),
    freshViewer(life),
  ]);
  const ids = new Set(keys.flatMap((k) => { const at = unscoped(k); return at?.key.startsWith(prefix) ? [at.uid] : []; }));
  if (signedIn) ids.add(signedIn);
  const names = { ...have }, found: Record<string, Person> = {};
  // the signed-in one may have been renamed; the others are asked once
  const later = Promise.all([...ids].filter((id) => id === signedIn || !have[id]?.n).map(async (id) => {
    const p = await person(life, id).catch(() => null);
    if (p && (p.displayName || p.name)) found[id] = names[id] = { n: p.displayName || p.name, u: p.name };
  })).then(async () => {
    if (Object.entries(found).some(([id, p]) => have[id]?.n !== p.n || have[id]?.u !== p.u)) await update([NAMES], (now) => ({ [NAMES]: { ...clean(now[NAMES]), ...found } })).catch(() => {});
    return names;
  });
  return { ids: [...ids].sort((a, b) => a - b), names: have, signedIn, later };
}
