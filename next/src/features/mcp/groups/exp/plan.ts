// How the experience tools are written: an action makes one request, plus the live values a price check read and what to do with the answer.
import { type Fetch, refusal } from "../../worker/roblox";
import { floorGuard, priceGuard } from "../../worker/spend";
import { clampLimit, isObj, type Obj, posInt, robux } from "../../worker/value";
import { type Action, call, check, fileOf, get, type Req, req, stop, transmit, twoStep, wrong } from "../kit";

export const DV = "https://develop.roblox.com", AP = "https://apis.roblox.com", GI = "https://gameinternationalization.roblox.com/v1";
export type Plan = Req & { quote?: Obj; after?(f: Fetch): Promise<unknown> };

/** A read, by address. */
export const read = (url: (p: Obj) => string): Action => call((p) => req("GET", url(p)));
/** A read that Roblox wants as POST: a dry run may send it. */
export const lookup = (make: (p: Obj) => Req): Action => (p, f) => { const r = make(p); return get(r.url, f, { method: r.method, body: r.body }); };
/** dryRun shows the request, files as name and size, and the live values. */
export const write = (make: (p: Obj, f: Fetch) => Plan | Promise<Plan>): Action => async (p, f, action) => {
  const { quote, after, ...r } = await make(p, f);
  if (p.dryRun !== true) {
    const a = await transmit(r, f, twoStep(p)); if (!a.ok) throw refusal(a);
    return after ? after(f) : a.data ?? { done: true };
  }
  const form = r.form && Object.fromEntries(Object.entries(r.form).map(([k, v]) => [k, Array.isArray(v) && v[0] instanceof Blob ? { file: v[1] as string, size: v[0].size } : v]));
  return { dryRun: true, action, method: r.method, url: r.url, ...(form ? { form } : r.body !== undefined ? { body: r.body } : {}), ...(quote ? { quote } : {}) };
};

// ── arguments of these tools ──
export const upload = (p: Obj): [Blob, string] => { const x = fileOf(p) ?? wrong("file must be a local file path."); return [x.blob, x.name]; };
export const langOf = (v: unknown, key = "languageCode"): string => typeof v === "string" && /^[a-z]{2,3}(?:[-_][A-Za-z0-9]{2,8})?$/.test(v) ? v : wrong(`${key} must be a language code such as "en" or "pt-br".`);
/** An id that is not a number, for a body. */
export const nameId = (p: Obj, key: string): string => typeof p[key] === "string" && /^[\w.:-]{1,200}$/.test(p[key]) ? p[key] : wrong(`${key} must be an id (letters, digits, _ . : -).`);
export const nameIds = (p: Obj, key: string): string[] => {
  const v = p[key];
  return Array.isArray(v) && v.length && v.length <= 50 && v.every((x) => typeof x === "string" && /^[\w.:-]{1,200}$/.test(x)) ? v as string[] : wrong(`${key} must be a list of 1-50 ids.`);
};
export const flag = (p: Obj, key: string): boolean => typeof p[key] === "boolean" ? p[key] : wrong(`${key} must be true or false.`);
/** Only fields that Roblox's address knows. */
export function fields(p: Obj, allowed: readonly string[], key = "settings"): Obj {
  const s = p[key];
  if (!isObj(s) || !Object.keys(s).length) return wrong(`${key} must be a non-empty object.`);
  const extra = Object.keys(s).filter((k) => !allowed.includes(k));
  return extra.length ? wrong(`${key} cannot set ${extra.join(", ")}. Allowed: ${allowed.join(", ")}.`) : s;
}
export const some = (p: Obj, keys: readonly string[]): Obj => Object.fromEntries(keys.filter((k) => p[k] !== undefined).map((k) => [k, p[k]]));
/** Left out when the chat gives none, except for lists that refuse a request without it. */
export const limit = (p: Obj, max = 100, def?: number): number | undefined => p.limit === undefined || !posInt(p.limit) ? def : clampLimit(p.limit, max, max);

// ── prices ──
export const objectAt = async (url: string, f: Fetch): Promise<Obj> => { const d = await get(url, f); return isObj(d) ? d : {}; };
/** "No price" reads as 0: an explicit null, or a missing one while it is off sale. Any other missing price stays unknown, and every guard refuses that. */
export const livePrice = (o: Obj, key: string, onSale?: unknown): unknown => (o[key] === null && onSale !== true) || (o[key] === undefined && onSale === false) ? 0 : o[key];
export function guard(live: unknown, p: Obj, what: string): Obj { check(priceGuard(live, p.expectedPrice, what, p.dryRun)); return { livePrice: live, expectedPrice: p.expectedPrice }; }
export const price = (p: Obj, key: string): number => robux(p[key]) ?? wrong(`${key} must be a whole number of Robux.`);
/** One Robux is the least Roblox takes for a product; for a pass that is a guess. */
export const atLeastOne = (n: number): void => check(floorGuard(n, 1));

/** With a universe next to the place, the place must be in it. */
export async function placeIn(p: Obj, f: Fetch): Promise<number> {
  const place = posInt(p.placeId) ?? wrong("placeId must be a positive integer."), u = p.universeId === undefined ? null : posInt(p.universeId) ?? wrong("universeId must be a positive integer.");
  if (!u) return place;
  const live = posInt((await objectAt(`${AP}/universes/v1/places/${place}/universe`, f)).universeId);
  return live === u ? place : stop("target_mismatch", `Place ${place} is in universe ${live ?? "(unreadable)"}, not ${u}. Nothing was changed.`);
}
