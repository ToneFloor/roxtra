// Fetch + cache layer for the user tags. Lazy (only for the ids it is asked about), batched (get-profiles takes many ids),
// cached per user for a day in chrome.storage.local with a size cap. All reads are public Roblox data; nothing is written to Roblox.
import { rbx } from "./api";
import { ensureMigrated } from "./userData";
import { G_CATS } from "./userStores";
import { readScoped, scopedKey, writeScoped, type Area } from "./userScope";
import { insightsBody, parseInsights, STRATEGY } from "./profileextras";
import {
  CACHE_MAX, PROFILE_BATCH, ROSTER_BREAKEVEN, STAFF_GROUP_ID, VIDEO_STAR_GROUP_ID,
  chunk, factsFromEntry, normalizeCats, parseGroupRoles, parseProfiles, parseRosterPage, parseUserRow, pruneCache, rosterFresh, stale,
  type Cache, type CategoryState, type Entry, type Facts, type Roster,
} from "./usertags";

const KEY_CACHE = "roxtra.tags.cache";
const KEY_ROSTER = "roxtra.tags.roster";
const store = chrome.storage.local;
const scopedArea = store as unknown as Area;

let mem: Cache | null = null;
let saveTimer: number | undefined;

export async function loadCache(): Promise<Cache> {
  if (!mem) mem = ((await store.get(KEY_CACHE))[KEY_CACHE] as Cache | undefined) ?? {};
  return mem;
}
function scheduleSave() {
  if (saveTimer !== undefined) return;
  saveTimer = window.setTimeout(async () => {
    saveTimer = undefined;
    if (mem) { mem = pruneCache(mem, Date.now(), undefined, CACHE_MAX); await store.set({ [KEY_CACHE]: mem }); }
  }, 600);
}
const slot = (c: Cache, id: number): Entry => (c[id] ??= {});

export const factsOf = (cache: Cache, id: number, now = Date.now()): Facts => factsFromEntry(id, cache[id], now);

export type Want = {
  profile?: boolean;                        // verified (one batched request per 100 users)
  groups?: boolean;                         // staff + Video Star
  rosterOk?: boolean;                       // false: for a long list (> ROSTER_BREAKEVEN) do not read the staff/star rosters (up to 120 requests); default true
  account?: "single" | "insights" | false;  // created + banned: users/{id} (one user) or logged-in insights (batched)
};
export type ResolveInfo = { rosterUsed: boolean; /** the groups stage was left out because rosterOk is false */ rosterSkipped?: boolean; failed: string[] };

/** Fill the cache for `ids`. Skips whatever is already fresh. `onStage` fires after each stage so the UI can draw partial results. */
export async function resolveFacts(ids: number[], want: Want, onStage?: (stage: string) => void): Promise<ResolveInfo> {
  const cache = await loadCache();
  const info: ResolveInfo = { rosterUsed: false, failed: [] };
  const now = Date.now();
  const valid = [...new Set(ids)].filter((i) => Number.isSafeInteger(i) && i > 0);

  if (want.profile) {
    const need = stale(cache, valid, "a", now);
    for (const part of chunk(need, PROFILE_BATCH)) {
      try {
        const r = await rbx<unknown>("https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles", {
          method: "POST", ttl: 60_000, body: { userIds: part, fields: ["isVerified"] },
        });
        const got = parseProfiles(r);
        for (const [id, p] of got) Object.assign(slot(cache, id), { a: now, v: p.verified ? 1 : 0 });
        if (!got.size) info.failed.push("profile");
      } catch { info.failed.push("profile"); }
      scheduleSave(); onStage?.("profile");
    }
  }

  if (want.groups) {
    const need = stale(cache, valid, "g", now);
    if (need.length > ROSTER_BREAKEVEN && want.rosterOk === false) {
      info.rosterSkipped = true;
    } else if (need.length > ROSTER_BREAKEVEN) {
      const roster = await getRoster(now);
      if (roster) {
        info.rosterUsed = true;
        for (const id of need) {
          const e = slot(cache, id);
          e.g = now; const s = roster.staff[id], t = roster.star[id];
          if (s) e.s = s; else delete e.s;
          if (t) e.t = t; else delete e.t;
        }
      } else info.failed.push("groups");
    } else {
      await Promise.all(need.map(async (id) => {
        try {
          const r = parseGroupRoles(await rbx<unknown>(`https://groups.roblox.com/v1/users/${id}/groups/roles?includeLocked=true`, { ttl: 60_000 }));
          if (!r) return;
          const e = slot(cache, id);
          e.g = now; if (r.staff) e.s = r.staff; else delete e.s;
          if (r.star) e.t = r.star; else delete e.t;
        } catch { info.failed.push("groups"); }
      }));
    }
    scheduleSave(); onStage?.("groups");
  }

  if (want.account === "single" && valid.length === 1) {
    const id = valid[0];
    if (stale(cache, [id], "u", now).length) {
      try {
        const u = parseUserRow(await rbx<unknown>(`https://users.roblox.com/v1/users/${id}`, { ttl: 60_000 }));
        if (u) { const e = slot(cache, id); e.u = now; e.b = u.banned ? 1 : 0; if (u.created !== null) e.c = u.created; }
      } catch { info.failed.push("account"); }
      scheduleSave(); onStage?.("account");
    }
  } else if (want.account === "insights") {
    // Logged-in only (Roblox answers 401 otherwise): failure just means "no New/Veteran tags".
    const need = stale(cache, valid, "u", now);
    for (const part of chunk(need, 100)) {
      try {
        const r = await rbx<unknown>("https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights", {
          method: "POST", ttl: 300_000, retry429: false, body: insightsBody(part, STRATEGY.TC),
        });
        for (const id of part) {
          const c = parseInsights(r, id).accountCreated;
          if (c) Object.assign(slot(cache, id), { u: now, c });
        }
      } catch { info.failed.push("account"); }
      scheduleSave(); onStage?.("account");
    }
  }
  return info;
}

// ── Group rosters: ~38 requests once a day, cheaper than one request per user for big lists ──────────────────────
// A failed read is remembered for an hour in this tab (reloads included): retrying costs up to 120 requests.
const ROSTER_FAIL = "roxtra.tags.rosterFail", ROSTER_RETRY_MS = 3_600_000;
const rosterFailedAt = () => { try { return Number(sessionStorage.getItem(ROSTER_FAIL)) || 0; } catch { return 0; } };
let rosterP: Promise<Roster | null> | null = null;
function getRoster(now: number): Promise<Roster | null> {
  return (rosterP ??= (async () => {
    try {
      const saved = (await store.get(KEY_ROSTER))[KEY_ROSTER] as Roster | undefined;
      if (rosterFresh(saved, now)) return saved;
      if (now - rosterFailedAt() < ROSTER_RETRY_MS) return null;
      sessionStorage.setItem(ROSTER_FAIL, String(now)); // set first, so leaving the page mid-read counts too
      const [staff, star] = [await fetchRoster(STAFF_GROUP_ID), await fetchRoster(VIDEO_STAR_GROUP_ID)];
      if (!staff || !star) return null;           // never store a half-read roster: that would hide people for a day
      const r: Roster = { t: now, staff, star };
      await store.set({ [KEY_ROSTER]: r });
      sessionStorage.removeItem(ROSTER_FAIL);
      return r;
    } catch { return null; }
  })().finally(() => { setTimeout(() => { rosterP = null; }, 5000); }));
}
async function fetchRoster(groupId: number): Promise<Record<string, string> | null> {
  const out: Record<string, string> = {};
  let cursor = "";
  for (let page = 0; page < 60; page++) {
    const r = parseRosterPage(await rbx<unknown>(
      `https://groups.roblox.com/v1/groups/${groupId}/users?limit=100&sortOrder=Asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { ttl: 0 }));
    if (!r) return null;
    for (const [id, role] of r.rows) out[id] = role;
    if (!r.next) return out;
    cursor = r.next;
  }
  return null; // more pages than expected: treat as unreliable
}

// ── Your own categories (local only, per Roblox account: key@<viewer id>) ───────────────────────────────────────────
// `viewer` is the signed-in account (shared/session.ts). Unknown (logged out): nothing is read and nothing is saved.
const KEY_CATS = "roxtra.tags.cats";
export const loadCats = async (viewer: number | null): Promise<CategoryState> => {
  await ensureMigrated(G_CATS, viewer);
  return normalizeCats((await readScoped(scopedArea, viewer, [KEY_CATS]))?.[KEY_CATS]);
};
export const saveCats = async (viewer: number | null, s: CategoryState): Promise<boolean> => {
  await ensureMigrated(G_CATS, viewer);
  return writeScoped(scopedArea, viewer, { [KEY_CATS]: s });
};
/** Read-modify-write of the categories store (fresh read right before the write, so another tab's change is not lost). Returns the
 *  saved state, or null when nothing was saved (logged out). */
export const updateCats = async (viewer: number | null, fn: (s: CategoryState) => CategoryState): Promise<CategoryState | null> => {
  if (!viewer) return null;
  const next = fn(await loadCats(viewer));
  return (await saveCats(viewer, next)) ? next : null;
};
/** The storage key of the categories store for one account (storage.onChanged listeners). */
export const catsKey = (viewer: number | null): string | null => scopedKey(KEY_CATS, viewer);
export const newCatId = () => "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
