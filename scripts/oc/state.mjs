// What is on disk next to mcp.mjs: roxtra-mcp/link-<16 hex>/ is one connection, with report.json (the one shared role report, checked again on
// every read) and, while the browser is there, bridge.json (pipe and token). Connect names a new folder and disconnect deletes them all, so
// a late write of an old connection finds its folder gone instead of undoing the disconnect. No locks: each browser message may be its own process.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_BYTES, parseSnapshot } from "../agent.mjs";

export const HOME = join(dirname(fileURLToPath(import.meta.url)), "..");
export const HOST_FILE = join(HOME, "native-host.json");
const ROOT = join(HOME, "roxtra-mcp");
/** @param {unknown} v @returns {v is Record<string, any>} */
export const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
/** @param {object} o @param {string[]} keys */
export const onlyKeys = (o, keys) => Object.keys(o).every((k) => keys.includes(k));
/** @param {string} l @param {string} name */
export const inLink = (l, name) => join(ROOT, l, name);
export const linkExists = (/** @type {string} */ l) => existsSync(join(ROOT, l));
/** Deleting may fail (a file in use on Windows) or do half the job. */
export const quietRm = (/** @type {string} */ file) => { try { rmSync(file, { force: true }); } catch { /* already gone */ } };

/** The connection's folder name. After two connects at once everyone picks the same one. */
export function link() {
  try { return readdirSync(ROOT).filter((n) => /^link-[0-9a-f]{16}$/.test(n)).sort()[0] ?? null; } catch { return null; }
}
/** null: not connected. `report` is null when nothing is shared yet, or the file is damaged. */
export function load() {
  const l = link(); if (!l) return null;
  const file = inLink(l, "report.json");
  try { return { link: l, report: statSync(file).size > 2 * MAX_BYTES ? null : parseSnapshot(readFileSync(file, "utf8")) }; } catch { return { link: l, report: null }; }
}
export const status = (st = load()) => ({ ok: true, connected: !!st, hasReport: !!st?.report, takenAt: st?.report?.takenAt ?? null });
/** The connection, made when there is none. Throws when the folder cannot be made. */
export function connect() {
  if (!link()) mkdirSync(join(ROOT, `link-${randomBytes(8).toString("hex")}`), { recursive: true });
  const st = load(); if (!st) throw new Error("no link");
  return st;
}
/** True once everything is really gone. */
export function disconnect() {
  try { rmSync(ROOT, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); } catch { /* the answer below */ }
  return !existsSync(ROOT);
}
/** Replaces a file in one step; readers never see half of it. Fails when the connection is gone. @param {string} file @param {unknown} value */
export function replaceFile(file, value, space = 0) {
  const tmp = `${file}.${process.pid}.tmp`;
  try { writeFileSync(tmp, JSON.stringify(value, null, space), { mode: 0o600 }); renameSync(tmp, file); } catch (e) { quietRm(tmp); throw e; }
}
/** @returns {{pipe: string, token: string, pid?: number} | null} */
export function readBridge(l = link()) {
  try {
    const b = JSON.parse(readFileSync(inLink(/** @type {string} */ (l), "bridge.json"), "utf8"));
    return isObj(b) && b.pipe && typeof b.pipe === "string" && b.token && typeof b.token === "string" ? /** @type {any} */ (b) : null;
  } catch { return null; }
}
