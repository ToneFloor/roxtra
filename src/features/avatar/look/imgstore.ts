// Pictures Roblox built for us, remembered by what they show. Keys and shape are 0.8.0's: { "<id>": { k: definition, u: address, t: when } }.
export type ImgEntry = { k: string; u: string; t: number };
export type ImgStore = Record<string, ImgEntry>;
export const IMG_KEEP_MS = 30 * 86_400_000, IMG_MAX = 150;
export const imageOk = (u: unknown): u is string => { try { const x = new URL(String(u)); return typeof u === "string" && x.protocol === "https:" && x.hostname.endsWith(".rbxcdn.com"); } catch { return false; } };
/** Only entries that make sense, none older than 30 days. */
export function cleanImgStore(raw: unknown, now: number): ImgStore {
  const out: ImgStore = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [id, v] of Object.entries(raw as Record<string, Partial<ImgEntry> | null>)) {
    if (/^[1-9]\d{0,14}$/.test(id) && v && typeof v.k === "string" && v.k && imageOk(v.u) && typeof v.t === "number" && now - v.t <= IMG_KEEP_MS && v.t <= now + 60_000) out[id] = { k: v.k, u: v.u, t: v.t };
  }
  return out;
}
/** A picture of exactly this definition, however old. */
export const sameDefinition = (s: ImgStore, id: number, key: string): string | null => { const e = s[id]; return e?.k === key ? e.u : null; };
/** With this one added; the oldest go first. */
export function putImage(s: ImgStore, id: number, key: string, url: string, now: number): ImgStore {
  const all: [string, ImgEntry][] = Object.entries({ ...s, [String(id)]: { k: key, u: url, t: now } });
  return Object.fromEntries(all.length <= IMG_MAX ? all : all.sort(([, a], [, b]) => b.t - a.t).slice(0, IMG_MAX));
}
