// The rebuilt picture of a banned account: what Roblox's renderer answers, and the pictures we keep. No requests here.
import { isDrawing } from "../../../core/again";
import { obj } from "../parse.shared";

export const PICTURE = { thumbnailId: 1, thumbnailType: "2d", size: "420x420" } as const;
/** A picture on Roblox's own servers. Anything else is never shown. */
export const imageOk = (u: unknown): u is string => typeof u === "string" && URL.canParse(u) && new URL(u).protocol === "https:" && /\.rbxcdn\.com$/i.test(new URL(u).hostname);
export type Outcome = { kind: "done"; url: string } | { kind: "pending" } | { kind: "fail" };
export function outcome(v: unknown): Outcome {
  const o = obj(v), url = o?.["imageUrl"];
  return o?.["state"] === "Completed" && imageOk(url) ? { kind: "done", url } : { kind: isDrawing(o?.["state"]) ? "pending" : "fail" };
}
export const TRIES = 8, GAP = 1500;

/** k: hash of the avatar it shows. t: when it was made. Stored like this since 0.8.0. */
export type Entry = { k: string; u: string; t: number };
export type Pictures = Readonly<Record<string, Entry>>;
const DAY = 86_400_000;
export const MAX = 150;
/** Stored data without what is broken, foreign or older than 30 days. */
export function clean(raw: unknown, now: number): Pictures {
  return Object.fromEntries(Object.entries(obj(raw) ?? {}).flatMap(([id, v]): [string, Entry][] => {
    const e = obj(v), k = e?.["k"], u = e?.["u"], t = e?.["t"];
    return /^[1-9]\d{0,14}$/.test(id) && typeof k === "string" && k && imageOk(u) && typeof t === "number" && now - t <= 30 * DAY && t <= now + 60_000 ? [[id, { k, u, t }]] : [];
  }));
}
/** Made less than a day ago: used without asking. */
export const fresh = (all: Pictures, id: number, now: number): string | null => { const e = all[id]; return e && now - e.t < DAY ? e.u : null; };
/** Older, but still the same avatar. */
export const same = (all: Pictures, id: number, key: string): string | null => all[id]?.k === key ? all[id].u : null;
/** With this one added; the oldest go first. */
export const put = (all: Pictures, id: number, k: string, u: string, t: number): Pictures =>
  Object.fromEntries((Object.entries({ ...all, [id]: { k, u, t } }) as [string, Entry][]).sort(([, a], [, b]) => b.t - a.t).slice(0, MAX));
