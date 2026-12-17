// "Whose data am I looking at" bar for the Playtime and Activity pages (options pages only). Local data only.
// The signed-in account comes from ONE users/authenticated call with the user's own session (the same call the pages already
// made); other accounts that have data on this computer are found by looking at storage key NAMES, and their display names are
// read once from the public users API (GET, no session) and cached. Nothing is written to Roblox, nothing leaves the browser
// except those public name lookups.
import { storageKeys } from "./accounts";
import { h, injectStyle } from "./dom";
import {
  K_USER_NAMES, cleanNames, nameLabel, usersInKeys, validUserId, type Area, type PersonName,
} from "./userScope";

export type Who = { id: number; n: string; u: string };

/** The account signed in to Roblox in this browser, or null (logged out / offline / refused). */
export async function signedInUser(f: typeof fetch = fetch): Promise<Who | null> {
  try {
    const res = await f("https://users.roblox.com/v1/users/authenticated", { credentials: "include", cache: "no-store", headers: { accept: "application/json" } });
    if (!res.ok) return null;
    const j = (await res.json()) as { id?: unknown; name?: unknown; displayName?: unknown };
    const id = validUserId(j?.id);
    if (id === null) return null;
    const u = typeof j.name === "string" ? j.name : "";
    return { id, u, n: typeof j.displayName === "string" && j.displayName ? j.displayName : u || `User ${id}` };
  } catch { return null; }
}

/** Accounts that own at least one stored key with one of `prefixes`, plus the signed-in one (it may simply have no data yet). */
export async function usersWithData(area: Area, prefixes: string[], signedIn: number | null): Promise<number[]> {
  const ids = new Set(usersInKeys(await storageKeys(area), prefixes));
  if (signedIn !== null) ids.add(signedIn);
  return [...ids].sort((a, b) => a - b);
}

/** Names for `ids`: the cache first, then at most `max` public lookups for the missing ones (failures stay "User N"). */
export async function namesFor(area: Area, ids: number[], me: Who | null, f: typeof fetch = fetch, max = 12): Promise<Record<string, PersonName>> {
  const names = cleanNames((await area.get(K_USER_NAMES))[K_USER_NAMES]);
  let dirty = false;
  if (me && (names[String(me.id)]?.n !== me.n || names[String(me.id)]?.u !== me.u)) { names[String(me.id)] = { n: me.n, u: me.u }; dirty = true; }
  const missing = ids.filter((id) => !names[String(id)]).slice(0, max);
  await Promise.all(missing.map(async (id) => {
    try {
      const res = await f(`https://users.roblox.com/v1/users/${id}`, { credentials: "omit", cache: "no-store" });
      if (!res.ok) return;
      const j = (await res.json()) as { name?: unknown; displayName?: unknown };
      const u = typeof j?.name === "string" ? j.name : "";
      const n = typeof j?.displayName === "string" && j.displayName ? j.displayName : u;
      if (n) { names[String(id)] = { n, u }; dirty = true; }
    } catch { /* stays "User N" */ }
  }));
  if (dirty) await area.set({ [K_USER_NAMES]: names }).catch(() => undefined);
  return names;
}

injectStyle("rx-vu-style", `
.vu-bar{background:var(--card);border:1px solid var(--line);border-radius:14px;margin-top:16px;padding:12px 18px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.vu-bar label{font-weight:600}
.vu-bar select{background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:6px 10px;font:inherit;min-width:220px}
.vu-bar .vu-note{color:var(--mut);font-size:12px;flex:1 1 260px}
.vu-bar .vu-other{border:1px solid var(--acc);color:var(--acc);border-radius:99px;font-size:12px;font-weight:600;padding:0 8px}
`);

export type BarOpts = {
  signedIn: number | null; viewing: number | null; ids: number[]; names: Record<string, PersonName>;
  what: string;                       // "playtime" | "activity"
  onPick(id: number): void;
};
/** The picker. Always visible, so it is clear whose data the page shows even when there is only one account. */
export function viewerBar(o: BarOpts): HTMLElement {
  const sel = h("select", { id: "vu-select", "aria-label": `Whose ${o.what} to show`, onchange: (e: Event) => { const v = validUserId((e.target as HTMLSelectElement).value); if (v !== null) o.onPick(v); } },
    o.ids.length ? o.ids.map((id) => h("option", { value: String(id), selected: id === o.viewing ? true : undefined },
      nameLabel(id, o.names) + (id === o.signedIn ? " (signed in now)" : ""))) : h("option", { value: "" }, "No account"));
  sel.disabled = !o.ids.length;
  const other = o.viewing !== null && o.signedIn !== null && o.viewing !== o.signedIn;
  const note = o.signedIn === null
    ? `Not signed in to Roblox in this browser, so no ${o.what} is recorded now. You can still look at ${o.ids.length ? "the data saved on this computer" : "saved data once there is some"}.`
    : o.viewing === null ? `No ${o.what} is saved on this computer yet.`
    : other ? `This is another account's ${o.what}, saved only on this computer. Nothing here is sent anywhere.`
    : `Each Roblox account keeps its own ${o.what} on this computer. Pick another one to look at it.`;
  return h("section", { class: "vu-bar", id: "vu-bar" }, h("label", { for: "vu-select" }, "Showing data for"), sel,
    other ? h("span", { class: "vu-other", id: "vu-other" }, "Not the signed-in account") : null, h("span", { class: "vu-note" }, note));
}
