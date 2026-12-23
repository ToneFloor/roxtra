// Things many features ask Roblox for, one by one, sent in groups and shared: pictures, names, presence, items, experiences, Plus.
// null always means "Roblox did not say", never "there is none".
import { isDrawing, passes } from "./again";
import { batch, read, sleep, whoIs, type Life } from "./net";

type Row = Readonly<Record<string, unknown>>;
export const rows = (v: unknown, key = "data"): Row[] => { const l = (v as Row | null)?.[key]; if (!Array.isArray(l)) throw new Error(`No ${key} in the answer`); return l.filter((r) => !!r && typeof r === "object"); };
export const id = (v: unknown): number | null => typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null;
export const text = (v: unknown, max = 200): string | null => typeof v === "string" && v.trim() ? v.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max) : null;
export const count = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;

// ── pictures ──
const KINDS = { "assets": "assetIds", "bundles/thumbnails": "bundleIds", "users/avatar": "userIds", "users/avatar-headshot": "userIds", "users/outfits": "userOutfitIds", "games/icons": "universeIds", "places/gameicons": "placeIds", "badges/icons": "badgeIds", "groups/icons": "groupIds", "looks": "" } as const;
export type ThumbKind = keyof typeof KINDS;
const pictures = new Map<string, ReturnType<typeof batch<number | string, string>>>(), drawing = new Set<string>(); // drawing: Roblox has not finished these
const LATER = [900, 900, 900, 5000, 15_000]; // ms before a picture that is still being drawn is asked for again; the last two also after a lost answer
/** The address of a picture, or null when Roblox has none (blocked, deleted, still being drawn after 23 s). Never let words wait for it.
 *  "looks", the published ones: only the batch address has them, and their ids are text, too long for a number. */
export async function thumb(life: Life, kind: ThumbKind, target: number | string, size = "150x150"): Promise<string | null> {
  const key = `${kind} ${size}`, looks = kind === "looks";
  for (let i = 0; ; i++) {
    let ask = pictures.get(key);
    if (!ask) pictures.set(key, ask = batch<number | string, string>({ max: 100, wait: 30, maxAge: 600_000, async load(l, ids) {
      const list = await read(l, `https://thumbnails.roblox.com/v1/${looks ? "batch" : `${kind}?${KINDS[kind]}=${ids.join(",")}&size=${size}&format=Webp`}`,
        { parse: rows, maxAge: 0, ...(looks ? { body: ids.map((targetId) => ({ requestId: targetId, type: "Look", targetId, size, format: "webp" })) } : {}) }), found = new Map<number | string, string>();
      for (const n of ids) drawing.delete(`${key} ${n}`);
      for (const r of list) {
        const t = looks ? text(r["requestId"]) : id(r["targetId"]), url = r["imageUrl"];
        if (t && r["state"] === "Completed" && typeof url === "string" && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//.test(url)) found.set(t, url);
        else if (t && isDrawing(r["state"])) drawing.add(`${key} ${t}`); // "Error" stays: Roblox says it for what does not exist
      }
      return found;
    } }));
    let url: string | null = null, lost: unknown;
    try { url = await ask(life, target); } catch (e) { if (!passes(e)) throw e; lost = e; i = Math.max(i, 3); }
    const ms = LATER[i];
    if (lost && !ms) throw lost;
    if (url || !ms || (!lost && !drawing.has(`${key} ${target}`))) return url;
    await sleep(life, ms);
  }
}
/** The pictures of this kind may have changed: the next one who needs one asks Roblox. */
export const forgetPictures = (kind: ThumbKind): void => { for (const key of pictures.keys()) if (key.startsWith(`${kind} `)) pictures.delete(key); };

// ── people ──
export type Person = { readonly id: number; readonly name: string; readonly displayName: string; readonly verified: boolean };
/** Names by user id, banned people included. Roblox's friends answers can hold empty names: this is where names come from. */
export const person = batch<number, Person>({ max: 100, maxAge: 600_000, load: async (l, ids) => new Map((await read(l, "https://users.roblox.com/v1/users", { body: { userIds: ids, excludeBannedUsers: false }, parse: rows, maxAge: 0 }))
  .flatMap((r) => { const u = id(r["id"]), name = text(r["name"], 40); return u && name ? [[u, { id: u, name, displayName: text(r["displayName"], 40) ?? name, verified: r["hasVerifiedBadge"] === true }]] : []; })) });

export type Presence = { readonly userId: number; readonly kind: "offline" | "online" | "ingame" | "studio"; readonly location: string; readonly placeId: number | null; readonly rootPlaceId: number | null; readonly universeId: number | null; readonly gameId: string | null; readonly lastOnline: string | null };
export const presence = batch<number, Presence>({ max: 100, maxAge: 20_000, load: async (l, ids) => new Map((await read(l, "https://presence.roblox.com/v1/presence/users", { body: { userIds: ids }, parse: (v) => rows(v, "userPresences"), maxAge: 0 }))
  .flatMap((r) => { const u = id(r["userId"]), t = r["userPresenceType"]; return u && typeof t === "number" ? [[u, { userId: u, kind: t === 1 ? "online" : t === 2 ? "ingame" : t === 3 ? "studio" : "offline", location: text(r["lastLocation"]) ?? "",
    placeId: id(r["placeId"]), rootPlaceId: id(r["rootPlaceId"]), universeId: id(r["universeId"]), gameId: text(r["gameId"], 60), lastOnline: text(r["lastOnline"], 40) }] as const] : []; })) });

let plus: { uid: number; answer: Promise<boolean | null> } | undefined;
/** Does the viewer have Roblox Plus? null: signed out, or Roblox did not say. */
export async function hasPlus(life: Life): Promise<boolean | null> {
  const uid = await whoIs(life).catch(() => null);
  if (!uid) return null;
  if (plus?.uid !== uid) {
    const answer = read({ signal: new AbortController().signal }, "https://apis.roblox.com/user-profile-api/v1/user/profiles/get-profiles", { body: { userIds: [uid], fields: ["hasRobloxSubscription"] }, private: true, maxAge: 600_000, retry: false,
      parse: (v) => { const has = rows(v, "profileDetails").find((r) => r["userId"] === uid)?.["hasRobloxSubscription"]; if (typeof has !== "boolean") throw new Error("Roblox did not say"); return has; } }).catch(() => null); // thrown, so it is not kept
    plus = { uid, answer };
    void answer.then((v) => { if (v === null) setTimeout(() => { plus = undefined; }, 10_000); });
  }
  return life.signal.aborted ? null : plus.answer;
}

// ── items and experiences: Roblox's own rows, with a checked id. Check every other field you use. ──
/** One Marketplace item: "Asset:123" or "Bundle:5" (they are different things). Up to 2 minutes old: ask with read({ fresh: true }) before buying. */
export const item = batch<`${"Asset" | "Bundle"}:${number}`, Row>({ max: 120, maxAge: 120_000, load: async (l, keys) => new Map((await read(l, "https://catalog.roblox.com/v1/catalog/items/details", { parse: rows, maxAge: 0,
  body: { items: keys.map((k) => { const [itemType, n] = k.split(":"); return { itemType, id: Number(n) }; }) } })).flatMap((r) => id(r["id"]) ? [[`${r["itemType"] === "Bundle" ? "Bundle" : "Asset"}:${id(r["id"])!}` as const, r]] : [])) });
export const experience = batch<number, Row>({ max: 50, maxAge: 60_000, load: async (l, ids) => new Map((await read(l, `https://games.roblox.com/v1/games?universeIds=${ids.join(",")}`, { parse: rows, maxAge: 0 })).flatMap((r) => id(r["id"]) ? [[id(r["id"])!, r]] : [])) });
export const votes = batch<number, { up: number; down: number }>({ max: 100, maxAge: 300_000, load: async (l, ids) => new Map((await read(l, `https://games.roblox.com/v1/games/votes?universeIds=${ids.join(",")}`, { parse: rows, maxAge: 0 }))
  .flatMap((r) => { const u = id(r["id"]), up = count(r["upVotes"]), down = count(r["downVotes"]); return u && up !== null && down !== null ? [[u, { up, down }]] : []; })) });
