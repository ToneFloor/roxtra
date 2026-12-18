// Pure logic for "show banned friends' real names and avatars" (setting friends.revealBanned). No DOM, no network, no chrome.*:
// unit tested in test/unit/reveal.test.mjs.
//
// What Roblox does (checked on a real logged-in account, 2026-12-16): a banned friend's Home tile still links to /users/<id>/profile,
// its label reads "Account Deleted" and its picture is Roblox's blocked-image placeholder
// https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/Webp/noFilter (the same image for every banned user;
// public thumbnails API: state "Blocked"). users.roblox.com/v1/users (POST, excludeBannedUsers:false) still returns their real name and
// display name (checked logged out: ids 6 and 17, banned, are returned; with excludeBannedUsers:true they are not). Their avatar picture
// has to be rebuilt: POST avatar.roblox.com/v1/avatar/render with the avatar definition, 2D (thumbnailId 1, as RoValra does).
import { definitionKey, renderBody, type RenderBody, type V2Avatar } from "./avatar3d";

export const BANNED_CHIP = "Banned";
/** Content hash of Roblox's blocked-image placeholder (identical for every banned user). */
export const PLACEHOLDER_HASH = "87249609dae614261c1058785f217b72";

const clean = (v: unknown, max = 80): string =>
  (typeof v === "string" ? v : "").replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "").trim().slice(0, max);

/** Is this an image URL of Roblox's blocked placeholder? https on *.rbxcdn.com, with the placeholder hash or the "UnapprovedImage" thumbnail type in the path. */
export function isPlaceholderSrc(src: string | null | undefined): boolean {
  if (!src) return false;
  let u: URL;
  try { u = new URL(src, "https://www.roblox.com"); } catch { return false; }
  if (u.protocol !== "https:" || !/\.rbxcdn\.com$/i.test(u.hostname)) return false;
  const p = u.pathname.toLowerCase();
  return p.includes(PLACEHOLDER_HASH) || p.split("/").includes("unapprovedimage");
}

/** Roblox's English label for a banned friend. Only one of two signals: the placeholder picture covers other languages. */
export const isDeletedLabel = (text: string | null | undefined): boolean => /^account deleted$/i.test((text ?? "").replace(/\s+/g, " ").trim());

/** `/users/123/profile` (absolute or relative, any locale prefix) -> 123, else null. `/users/profile`, `/users/friends` and `/users/123/friends` are not profile links. */
export function profileId(href: string | null | undefined): number | null {
  const m = /\/users\/(\d{1,15})\/profile(?:[/?#]|$)/i.exec(href ?? "");
  const n = m ? Number(m[1]) : 0;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// ── Identities (users.roblox.com/v1/users) ───────────────────────────────────
export type Identity = { id: number; name: string; displayName: string };
export const LOOKUP_MAX = 200; // ids per users lookup (Roblox's documented limit)

/** Ids to ask Roblox about: positive, unique, in order, in chunks of 200. [] means no request at all. */
export function lookupBatches(ids: Iterable<number>): number[][] {
  const seen = new Set<number>(), out: number[][] = [];
  for (const id of ids) {
    if (!Number.isSafeInteger(id) || id <= 0 || seen.has(id)) continue;
    seen.add(id);
    if (!out.length || out[out.length - 1].length >= LOOKUP_MAX) out.push([]);
    out[out.length - 1].push(id);
  }
  return out;
}

/** A name that is itself a placeholder ("[ Deleted ]", "Account Deleted", "Unavailable") is not a real identity: nothing is revealed for it. */
const placeholderName = (n: string): boolean => !n || /^\[.*\]$|^unavailable$/i.test(n) || isDeletedLabel(n);

/** Rows of the users lookup -> identities by id. A bad row (no id, no real name) is dropped without hiding the others. */
export function parseIdentities(raw: unknown): Map<number, Identity> {
  const out = new Map<number, Identity>();
  const rows = (raw as { data?: unknown } | null)?.data;
  for (const r of Array.isArray(rows) ? rows : []) {
    const id = Number((r as { id?: unknown })?.id);
    const name = clean((r as { name?: unknown })?.name, 40);
    const dn = clean((r as { displayName?: unknown })?.displayName, 60);
    if (!Number.isSafeInteger(id) || id <= 0 || placeholderName(name) || placeholderName(dn || name)) continue;
    out.set(id, { id, name, displayName: dn || name });
  }
  return out;
}

export type Signals = { labelHit: boolean; hashHit: boolean; labelText: string; /** this entry was already revealed by us (its label no longer says "Account Deleted") */ ours?: boolean;
  /** a Friends page card with no real name on it ("Unavailable"): revealed only from a users GET that says isBanned, and Banned only if true */ check?: boolean };
/**
 * Should this entry be revealed? The Roblox label is the sure sign. A placeholder picture alone is not (a moderated picture of a
 * normal friend looks the same), so then the visible label must differ from the real name: that is a localized "Account Deleted".
 * Nothing is revealed without an identity from Roblox.
 */
export function shouldReveal(sig: Signals, ident: Identity | undefined): boolean {
  if (!ident) return false;
  if (sig.labelHit || sig.ours) return true;
  if (!sig.hashHit) return false;
  const t = sig.labelText.trim().toLowerCase();
  return t !== ident.displayName.toLowerCase() && t !== ident.name.toLowerCase() && t !== `@${ident.name.toLowerCase()}`;
}

// ── Avatar picture: render body, response, cache ─────────────────────────────
export const RENDER_2D = { thumbnailId: 1, thumbnailType: "2d", size: "420x420" } as const;
/** POST body of avatar.roblox.com/v1/avatar/render for a normal 2D picture (the 3D body with the 2D thumbnail config). */
export function renderBody2d(av: V2Avatar): RenderBody {
  const b = renderBody(av);
  return { ...b, thumbnailConfig: { ...RENDER_2D } };
}
export const avatarKey = (body: RenderBody): string => definitionKey(body);

export const imageOk = (u: unknown): u is string => {
  if (typeof u !== "string") return false;
  try { const x = new URL(u); return x.protocol === "https:" && /\.rbxcdn\.com$/i.test(x.hostname); } catch { return false; }
};

export type RenderOutcome = { kind: "done"; url: string } | { kind: "pending" } | { kind: "fail" };
/** `{state, imageUrl}` of the render route. Only a Completed answer with an https Roblox CDN URL counts as done; Pending is polled; anything else fails. */
export function renderOutcome(r: unknown): RenderOutcome {
  const o = r as { state?: unknown; imageUrl?: unknown } | null;
  if (o?.state === "Completed" && imageOk(o.imageUrl)) return { kind: "done", url: o.imageUrl };
  return o?.state === "Pending" ? { kind: "pending" } : { kind: "fail" };
}
export const RENDER_TRIES = 8;
export const RENDER_GAP_MS = 1500;

export type ImgEntry = { k: string; u: string; t: number };
export type ImgStore = Record<string, ImgEntry>;
export const IMG_FRESH_MS = 86_400_000;      // used as is for a day
export const IMG_KEEP_MS = 30 * 86_400_000;  // kept 30 days so a stale entry can be re-confirmed by its definition hash without a new render
export const IMG_MAX = 150;
export const IMG_BASE = "roxtra.reveal.img"; // per account (userScope): base key, real key = base@<viewer id>
export const IMG_SESSION = "rx.reveal.img";   // sessionStorage, one tab

/** A stored map -> only valid entries (known user id, key, https CDN url, time), none older than 30 days. */
export function cleanImgStore(raw: unknown, now: number): ImgStore {
  const out: ImgStore = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const e = v as Partial<ImgEntry> | null;
    if (!/^[1-9]\d{0,14}$/.test(k) || !e || typeof e.k !== "string" || !e.k || !imageOk(e.u) || typeof e.t !== "number" || !Number.isFinite(e.t)) continue;
    if (now - e.t > IMG_KEEP_MS || e.t > now + 60_000) continue;
    out[k] = { k: e.k, u: e.u, t: e.t };
  }
  return out;
}
/** The picture to use without asking Roblox anything: stored under a day ago. */
export function freshImage(store: ImgStore, uid: number, now: number): string | null {
  const e = store[String(uid)];
  return e && now - e.t < IMG_FRESH_MS && now - e.t >= -60_000 ? e.u : null;
}
/** A stored picture rendered from this exact avatar definition (any age): reused instead of a new render. A different definition (the avatar changed) never matches. */
export function sameDefinition(store: ImgStore, uid: number, key: string): string | null {
  const e = store[String(uid)];
  return e && e.k === key ? e.u : null;
}
/** The store with this entry added (newest wins); at most IMG_MAX entries, the oldest dropped first. Never mutates `store`. */
export function putImage(store: ImgStore, uid: number, key: string, url: string, now: number): ImgStore {
  const all = { ...store, [String(uid)]: { k: key, u: url, t: now } };
  const ids = Object.keys(all);
  if (ids.length <= IMG_MAX) return all;
  for (const id of ids.sort((a, b) => all[a].t - all[b].t).slice(0, ids.length - IMG_MAX)) delete all[id];
  return all;
}

/** A friends-API row that Roblox gives no usable name for ("" or a placeholder): worth asking the users lookup about. A row with a normal display name is never looked up. */
export const looksDeleted = (f: { displayName?: string | null; name?: string | null; flagged?: boolean }): boolean => {
  const dn = (f.displayName ?? "").trim();
  return f.flagged === true || !dn || isDeletedLabel(dn) || /^\[.*\]$/.test(dn);
};
