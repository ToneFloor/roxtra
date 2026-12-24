// Gets an item's file the way Roblox's own tools do: assetdelivery answers with a short-lived address, the bytes come from there, without cookies.
// Read on this computer, never changed or sent anywhere. After a press, or for the item's attributes. The last file is kept, so all of them share it.
import type { Life } from "../../../core/net";
import { statusOf, type Ask } from "../ask";
import { fileName, fileKind, isXmlModel, pickRefs, safeName, sniffExt, type Ref } from "./kind";

export { fileKind };
const MAX = 16 * 1024 * 1024, SLOWEST = 60_000;
export type Why = "login" | "denied" | "missing" | "too-big" | "network";
export class AssetFileError extends Error {
  constructor(readonly why: Why, msg: string = why) { super(msg); }
}
const WORDS: Readonly<Record<Why, string>> = {
  login: "Log in to Roblox to open this file.",
  denied: "Roblox doesn't share this file with your account.",
  missing: "Roblox has no file for this item.",
  "too-big": "This file is too large to open here.",
  network: "Couldn't reach Roblox. Try again in a moment.",
};
export const NOTHING = "This item has no image inside it.";
export class NoImage extends Error {}
export const fileMessage = (e: unknown): string => (e instanceof NoImage ? NOTHING : e instanceof Error && e.message === "window" ? "Couldn't open this. Try again."
  : e instanceof AssetFileError ? WORDS[e.why] : typeof (e as { status?: unknown } | null)?.status === "number" ? WORDS.network : "ROXTRA couldn't read this file."); // the last: it came, but it is not what we know

/** Older files come from *.rbxcdn.com, newer ones from contentdelivery.roblox.com. Anything else is refused. */
export function fileAddress(json: unknown): string {
  const all = (json as { locations?: unknown } | null)?.locations;
  for (const l of Array.isArray(all) ? all : []) {
    const at = (l as { location?: unknown } | null)?.location, u = typeof at === "string" && URL.canParse(at) ? new URL(at) : null;
    if (u && u.protocol === "https:" && !u.port && !u.username && /^[a-z0-9-]+\.(rbxcdn|roblox)\.com$/i.test(u.hostname)) return u.href;
  }
  throw new AssetFileError("missing", "no address");
}
/** Reads at most `max` bytes: what the server says about the size is not trusted. */
async function download(url: string, signal: AbortSignal, max = MAX, slowest = SLOWEST): Promise<Uint8Array> {
  const slow = AbortSignal.any([signal, AbortSignal.timeout(slowest)]);
  try {
    const r = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: slow });
    if (!r.ok || !r.body) throw new AssetFileError(r.status === 404 ? "missing" : "network", `HTTP ${r.status}`);
    if (Number(r.headers.get("content-length") ?? 0) > max) { void r.body.cancel(); throw new AssetFileError("too-big"); }
    const parts: Uint8Array[] = [], from = r.body.getReader();
    let size = 0;
    for (;;) {
      const { done, value } = await from.read();
      if (done) break;
      if ((size += value.length) > max) { void from.cancel(); throw new AssetFileError("too-big"); }
      parts.push(value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  } catch (e) {
    signal.throwIfAborted();
    throw e instanceof AssetFileError ? e : new AssetFileError("network", String(e));
  }
}

/** Everything a button needs: how to ask, and when to stop. */
export type From = { ask(life: Life): Ask; signal: AbortSignal; refs(bytes: Uint8Array): Promise<Ref[]> };
/** Where Roblox keeps the file. Only for who may have it: Roblox checks that. */
const address = (ask: From["ask"], life: Life, id: number, version: number): Promise<string> => ask(life)(`https://assetdelivery.roblox.com/v2/assetId/${id}${version ? `/version/${version}` : ""}`, { parse: fileAddress, private: true, maxAge: 60_000, retry: false })
  .catch((e: unknown) => { life.signal.throwIfAborted(); const s = statusOf(e); throw e instanceof AssetFileError ? e : new AssetFileError(s === 401 ? "login" : s === 403 ? "denied" : s === 404 ? "missing" : "network", String(e)); });
let last: { key: string; bytes: Promise<Uint8Array>; stop: AbortController; waiting: number } | null = null;
/** The last file is kept. A download that is still running ends when the last one who waits for it has stopped. */
export async function fileBytes({ ask, signal }: Pick<From, "ask" | "signal">, id: number, version = 0): Promise<Uint8Array> {
  signal.throwIfAborted();
  const key = `${id}/${version}`;
  let mine = last;
  if (mine?.key !== key || mine.stop.signal.aborted) {
    const stop = new AbortController(), life = { signal: stop.signal };
    const bytes = address(ask, life, id, version)
      .then((url) => download(url, stop.signal));
    const made = mine = last = { key, bytes, stop, waiting: 0 };
    bytes.catch(() => { if (last === made) last = null; }); // a failed one is asked for again
  }
  const it = mine;
  it.waiting++;
  let left!: () => void;
  const gone = new Promise<never>((_, no) => { left = () => no(signal.reason); signal.addEventListener("abort", left, { once: true }); });
  try { return await Promise.race([it.bytes, gone]); }
  finally { signal.removeEventListener("abort", left); if (!--it.waiting && signal.aborted) { if (last === it) last = null; it.stop.abort(); } } // harmless when it is done
}

/** Through a link to our own bytes, so no download permission is needed. */
export function saveBytes(bytes: Uint8Array, name: string): void {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/octet-stream" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
/** With the extension its bytes ask for. */
async function saveAsset(from: From, id: number, name: string): Promise<string> {
  const bytes = await fileBytes(from, id), ext = sniffExt(bytes);
  from.signal.throwIfAborted();
  saveBytes(bytes, safeName(name, id, ext));
  return ext;
}
/** The item's own file, for Studio. */
export async function saveModel(from: From, id: number, name: string, version = 0): Promise<string> {
  const bytes = await fileBytes(from, id, version), xml = isXmlModel(bytes);
  from.signal.throwIfAborted();
  saveBytes(bytes, fileName(version ? `${name} v${version}` : name, id, xml));
  return `Saved as .${xml ? "rbxmx" : "rbxm"}`;
}
/** One version of a place, for Studio. Places are big, so they get their own limits and are not kept.
 *  shortcut: the whole file is held in memory, stream it to a Blob when someone needs more than 256 MB. */
export async function savePlace({ ask, signal }: From, id: number, name: string, version: number): Promise<void> {
  const bytes = await download(await address(ask, { signal }, id, version), signal, 256 * 1024 * 1024, 600_000), kind = sniffExt(bytes);
  if (kind !== "rbxm" && kind !== "rbxmx") throw new AssetFileError("missing", "not a place");
  saveBytes(bytes, safeName(`${name} v${version}`, id, kind === "rbxm" ? "rbxl" : "rbxlx"));
}
/** The main button: a shirt's template, a decal's image, the sound, image, mesh or video itself, or the file for Studio. */
export async function saveMain(from: From, id: number, name: string, typeId: number): Promise<string> {
  const kind = fileKind(typeId);
  if (kind === "clothing" || kind === "decal") {
    const [image] = pickRefs(await from.refs(await fileBytes(from, id))).textures;
    if (!image) throw new NoImage();
    return `Saved as .${await saveAsset(from, image, `${name} ${kind === "clothing" ? "template" : "image"}`)}`;
  }
  return kind === "textured" || kind === "other" ? saveModel(from, id, name) : `Saved as .${await saveAsset(from, id, name)}`;
}
/** Files from one press. */
const MOST = 6;
/** The textures (and a gear's backpack icon), or the meshes, of a model. */
export async function saveParts(from: From, id: number, name: string, what: "textures" | "meshes"): Promise<string> {
  const found = pickRefs(await from.refs(await fileBytes(from, id))), all = found[what], ids = all.slice(0, MOST), icons = what === "textures" ? found.icons.slice(0, MOST) : [], word = what === "textures" ? "texture" : "mesh";
  if (!ids.length && !icons.length) return `No ${word} in this item's file.`;
  for (const [i, x] of ids.entries()) await saveAsset(from, x, `${name} ${word}${ids.length > 1 ? ` ${i + 1}` : ""}`);
  for (const x of icons) await saveAsset(from, x, `${name} icon`);
  return `Saved ${[ids.length ? `${ids.length}${all.length > MOST ? ` of ${all.length}` : ""} ${word}${ids.length > 1 ? (what === "textures" ? "s" : "es") : ""}` : "", icons.length ? "the backpack icon" : ""].filter(Boolean).join(" + ")}`;
}
