// What a guest did: guest-<name>.log next to guests.json, one JSON line per step, only ever added to. Every change (before it goes out, and again
// with its end), every refused call and every answer nobody can be sure of. Tool, action, ids and numbers: never a text, a code or a secret.
// The browser's activity list is short and for the eye; this file is the proof.
import { appendFileSync, closeSync, openSync, readFileSync, renameSync, statSync } from "node:fs";
import { join } from "node:path";
import { NEVER_ARGS } from "../tools/guest.mjs";
import { HOME, isObj, quietRm } from "./state.mjs";

const MAX = 5 * 1024 * 1024, KEEP_MS = 7 * 86_400_000, LINE = 16_000;
export const recordFile = (/** @type {string} */ name, dir = HOME) => join(dir, `guest-${name}.log`);
const stat = (/** @type {string} */ file) => statSync(file, { throwIfNoEntry: false });

/** Only what says whom or how much: numbers, yes or no, and ids. @param {any} v @param {string} key @returns {any} */
function plain(v, key = "") {
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (typeof v === "string") return (/(?:Ids?|^op|^tool|^action)$/.test(key) && /^[\w.-]{1,64}$/.test(v)) || /^[0-9a-f-]{36}$/i.test(v) ? v : undefined;
  if (Array.isArray(v)) { const a = v.map((x) => plain(x, key)).filter((x) => x !== undefined); return a.length ? a : undefined; }
  if (!isObj(v)) return undefined;
  const o = Object.entries(v).flatMap(([k, x]) => { const p = NEVER_ARGS.includes(k) ? undefined : plain(x, k); return p === undefined ? [] : [[k, p]]; });
  return o.length ? Object.fromEntries(o) : undefined;
}
/** Makes room when the file is full. What is younger than 7 days is never dropped for it, so filling the file hides nothing: it ends in an error here.
 *  @param {string} file */
function room(file) {
  if ((stat(file)?.size ?? 0) < MAX) return;
  const old = `${file}.old`, lock = `${file}.lock`;
  if (Date.now() - (stat(old)?.mtimeMs ?? 0) < KEEP_MS) throw new Error("full");
  try { closeSync(openSync(lock, "wx", 0o600)); } catch { // another chat of theirs is doing it; a lock left by a crash goes away
    if (Date.now() - (stat(lock)?.mtimeMs ?? Date.now()) > 10_000) quietRm(lock);
    return;
  }
  try { if ((stat(file)?.size ?? 0) >= MAX) renameSync(file, old); } finally { quietRm(lock); }
}
/** @param {string} name @param {Record<string, unknown>} entry */
function add(name, entry) {
  let line = JSON.stringify({ t: new Date().toISOString(), ...entry });
  if (line.length > LINE) line = JSON.stringify({ t: new Date().toISOString(), ...entry, args: undefined, cut: line.slice(0, LINE) });
  appendFileSync(recordFile(name), line + "\n", { mode: 0o600 });
}
/** Before a change goes out. Throws when it can't be written down: then the change must not happen. @param {string} name @param {string} id @param {string} tool @param {any} args */
export function begin(name, id, tool, args) { room(recordFile(name)); add(name, { id, tool, args: plain(args), result: "started" }); }
/** @param {string} name @param {string} id @param {string} tool @param {string} result */
export function end(name, id, tool, result) { try { add(name, { id, tool, result }); } catch { /* its start is there: it shows as a call without an end */ } }
/** A call that was not let through. @param {string} name @param {string} tool @param {any} args @param {string} why */
export function refusal(name, tool, args, why) {
  try { room(recordFile(name)); let a; try { a = plain(args); } catch { /* nested too deep to be a real call */ } add(name, { tool, args: a, result: "refused", why }); } catch { /* full: the file holds plenty of these */ }
}

/** The newest calls, newest first, each with its end. @param {string} name @param {string} dir @param {number} n
 *  @returns {{t: string, tool: string, args?: any, result: string, why?: string, cut?: string}[]} */
export function newest(name, dir, n) {
  const file = recordFile(name, dir), read = (/** @type {string} */ f) => { try { return readFileSync(f, "utf8").split("\n"); } catch { return []; } };
  /** @type {Map<string, string>} */
  const ends = new Map(), out = [];
  for (const line of [...read(`${file}.old`), ...read(file)].reverse()) {
    let e; try { e = JSON.parse(line); } catch { continue; }
    if (!isObj(e) || typeof e.tool !== "string") continue;
    if (e.id && e.result !== "started") { ends.set(e.id, e.result); continue; }
    out.push(/** @type {any} */ ({ ...e, result: e.id ? ends.get(e.id) ?? "no end: check on Roblox whether it happened" : e.result }));
    if (out.length === n) break;
  }
  return out;
}
