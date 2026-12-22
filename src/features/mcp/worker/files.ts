// Files come from the helper in pieces (512 KiB each, 20 MB at most) and are taken once by the call that uploads them.
import { bad, fail, type Failure, isObj, ok, posInt, type Result } from "./value";

export const LOGIN_CHANGED: Failure = fail("login_changed", "The browser login changed while the file was being sent. Nothing was uploaded. Check the active account and call again.");
const PIECE = 512 * 1024, PIECES = 40, KEEP = 10 * 60_000, SLOTS = 4;
const waiting = new Map<string, { parts: Uint8Array<ArrayBuffer>[]; count: number; got: number; at: number; login?: string | null }>();
const idOf = (d: unknown): string => isObj(d) && typeof d.fileId === "string" ? d.fileId : "";
const whole = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;

export const dropFile = (d: unknown): void => { waiting.delete(idOf(d)); };
/** The login a file arrived under; undefined when it is not here. */
export const stagedLogin = (d: unknown): string | null | undefined => waiting.get(idOf(d))?.login;
export function stageChunk(p: unknown, login?: string | null): Result {
  if (!isObj(p) || !/^[0-9a-f]{24}$/.test(idOf(p)) || typeof p.data !== "string" || p.data.length > PIECE * 1.4 || !whole(p.count, 1, PIECES) || !whole(p.index, 0, p.count - 1)) return bad("Bad file chunk.");
  const id = idOf(p), now = Date.now();
  for (const [k, w] of waiting) if (now - w.at > KEEP) waiting.delete(k);
  let w = waiting.get(id);
  if (!w) {
    if (waiting.size >= SLOTS) return fail("busy", "Too many file uploads are waiting. Retry in a minute.");
    waiting.set(id, w = { parts: new Array(p.count), count: p.count, got: 0, at: now, login });
  }
  if (w.count !== p.count) return bad("Bad file chunk.");
  if (w.login !== login) { waiting.delete(id); return LOGIN_CHANGED; }
  let bytes: Uint8Array<ArrayBuffer>;
  try { bytes = Uint8Array.from(atob(p.data), (c) => c.charCodeAt(0)); } catch { return bad("Bad file chunk."); }
  if (bytes.length > PIECE) return bad("Bad file chunk.");
  if (!w.parts[p.index]) w.got++;
  w.parts[p.index] = bytes; w.at = now;
  return ok({ received: w.got, count: w.count });
}

export type StagedFile = { blob: Blob; name: string; mime: string; size: number; sha256: string; width?: number; height?: number };
/** The file a call names with { fileId, name, mime, size, sha256 }, checked to be whole and unchanged. */
export async function takeFile(d: unknown): Promise<StagedFile | Failure> {
  if (!isObj(d) || !idOf(d) || typeof d.sha256 !== "string" || !Number.isSafeInteger(d.size)) return bad("file must be a local file path.");
  const w = waiting.get(idOf(d));
  dropFile(d);
  if (!w || w.got !== w.count) return fail("bad_file", "The file did not reach the browser whole. Retry the call.");
  const blob = new Blob(w.parts, { type: typeof d.mime === "string" ? d.mime : "application/octet-stream" });
  const sha256 = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer()))].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (blob.size !== d.size || sha256 !== d.sha256) return fail("bad_file", "The file changed on the way to the browser. Retry the call.");
  const width = posInt(d.width), height = posInt(d.height);
  return { blob, name: typeof d.name === "string" ? d.name : "file", mime: blob.type, size: blob.size, sha256, ...(width && height ? { width, height } : {}) };
}
