// The file with the user's Open Cloud keys (savePath). Roblox shows a key's secret once, so an entry must never get lost: several chats may save
// at the same time, so each adds its key under a lock file, and a file we cannot add to is found out before the key is made.
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync } from "node:fs";
import { dirname } from "node:path";
import { isObj, quietRm, replaceFile } from "./state.mjs";

const STALE_MS = 10_000, WAIT_MS = 20_000; // a save takes milliseconds: a lock this old was left by a process that died

/** @template T @param {string} file @param {() => T} run @returns {Promise<T>} */
async function locked(file, run) {
  const lock = `${file}.lock`;
  for (const end = Date.now() + WAIT_MS; ;) {
    try { closeSync(openSync(lock, "wx")); break; } catch (e) {
      const { code } = /** @type {NodeJS.ErrnoException} */ (e);
      if ((code !== "EEXIST" && code !== "EPERM") || Date.now() > end) throw e; // Windows says EPERM while the old one is being deleted
      let old = false; try { old = Date.now() - statSync(lock).mtimeMs > STALE_MS; } catch { /* free now */ }
      if (old) { const away = `${lock}.${process.pid}`; try { renameSync(lock, away); quietRm(away); } catch { /* somebody else did */ } }
      await new Promise((r) => setTimeout(r, 10 + Math.random() * 30));
    }
  }
  try { return run(); } finally { quietRm(lock); }
}
/** @param {string} file @returns {{keys: object[]} & Record<string, unknown>} */
function read(file) {
  if (!existsSync(file)) return { keys: [] };
  let v; try { v = JSON.parse(readFileSync(file, "utf8")); } catch { v = null; }
  if (!isObj(v) || !Array.isArray(v.keys)) throw new Error("bad keys file");
  return /** @type {any} */ (v);
}
/** Throws when a key could not be added: a damaged file, or a place we may not write to. Changes nothing. @param {string} file */
export async function checkKeysFile(file) {
  mkdirSync(dirname(file), { recursive: true });
  await locked(file, () => { read(file); if (existsSync(file)) closeSync(openSync(file, "r+")); });
}
/** @param {string} file @param {any} args @param {unknown} data */
export function saveKey(file, args, data) {
  const now = new Date().toISOString(), raw = isObj(args.rawBody) ? args.rawBody : {}, groupId = args.groupId ?? raw.groupId;
  const entry = { savedAt: now, name: args.name ?? raw.name, creatorType: groupId ? "Group" : args.creatorType ?? raw.creator?.type, creatorId: groupId ?? args.creatorId ?? raw.creator?.id, ...(isObj(data) ? data : {}) };
  mkdirSync(dirname(file), { recursive: true });
  return locked(file, () => { const all = read(file); replaceFile(file, { ...all, updatedAt: now, keys: [...all.keys, entry] }, 2); });
}
