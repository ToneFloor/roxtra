// MCP over stdio: one JSON-RPC message per line. Calls that only read run side by side and answer as they finish; a call that changes
// something waits for everything before it, and everything after it waits for it.
import { TOOLS, runsBeside } from "../tools/all.mjs";
import { callTool } from "./call.mjs";
import { isObj } from "./state.mjs";

const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const MAX_LINE = 16 * 1024 * 1024; // the longest argument is a 4,000,000 character script, and quotes and newlines count double
const INSTRUCTIONS = "ROXTRA. Live tools use the user's local ROXTRA browser bridge (click Connect MCP in the ROXTRA toolbar panel): saved accounts and switching, group and role/admin permissions, Open Cloud API keys, authenticated Roblox requests, and developer stats (experiences, monetization, revenue, transactions, audit log, badges, assets, users). Every tool runs right away; most write tools accept dryRun:true to preview. The 3 report tools answer from one shared two-role role report. Start with roxtra_help or roxtra_status.";

/** @type {Promise<unknown>} */
let writer = Promise.resolve();
/** @type {Set<Promise<unknown>>} */
const readers = new Set();
/** @template T @param {boolean} read @param {() => Promise<T>} run @returns {Promise<T>} */
function inOrder(read, run) {
  const p = (read ? writer : Promise.all([writer, ...readers])).then(run), over = p.then(() => {}, () => {});
  if (read) { readers.add(over); void over.then(() => readers.delete(over)); } else writer = over;
  return p;
}

/** @param {unknown} v */
const idOk = (v) => (typeof v === "string" && v.length <= 200) || Number.isSafeInteger(v);
/** @param {unknown} id @param {number} code @param {string} message */
const refuse = (id, code, message) => ({ jsonrpc: "2.0", id: idOk(id) ? id : null, error: { code, message } });
/** Whose tools these are: everything for the owner, less for a guest (guest.mjs). @typedef {{tools(): object[], call(name: string, args: unknown): Promise<object>, instructions: string}} Desk */
/** @type {Desk} */
const OWNER = { tools: () => TOOLS, call: callTool, instructions: INSTRUCTIONS };
/** @param {Desk} desk @param {string} line @returns {Promise<object | null>} null: a notification, no answer */
async function answer(desk, line) {
  let m; try { m = JSON.parse(line); } catch { return refuse(null, -32700, "parse error"); }
  if (!isObj(m) || m.jsonrpc !== "2.0" || typeof m.method !== "string") return refuse(isObj(m) ? m.id : null, -32600, "invalid request");
  if (!("id" in m)) return null;
  if (!idOk(m.id)) return refuse(null, -32600, "invalid request id");
  const ok = (/** @type {object} */ result) => ({ jsonrpc: "2.0", id: m.id, result }), p = isObj(m.params) ? m.params : {};
  switch (m.method) {
    case "initialize": return ok({ protocolVersion: VERSIONS.includes(p.protocolVersion) ? p.protocolVersion : VERSIONS[0], capabilities: { tools: {} }, serverInfo: { name: "roxtra", version: "2" }, instructions: desk.instructions });
    case "ping": return ok({});
    case "tools/list": return ok({ tools: desk.tools() });
    case "tools/call": {
      if (!TOOLS.some((t) => t.name === p.name)) return refuse(m.id, -32602, "unknown tool");
      try { return ok(await inOrder(runsBeside(p.name, p.arguments), () => desk.call(p.name, p.arguments))); } catch { return refuse(m.id, -32603, "internal error"); } // never leave a chat waiting
    }
    default: return refuse(m.id, -32601, "method not found");
  }
}

/** Finds the top-level "id" of a line that is too long to keep, so its refusal reaches the call that waits for it. */
export function idFinder() {
  let depth = 0, inText = false, escaped = false, text = "", key = "", value = false, number = "", /** @type {unknown} */ id = null;
  const endValue = () => { if (key === "id" && number) id = Number(number); key = number = ""; value = false; };
  return {
    get id() { return id; },
    /** @param {string} s */
    feed(s) {
      for (const c of s) {
        if (inText) {
          if (escaped) escaped = false; else if (c === "\\") escaped = true;
          else if (c === '"') { inText = false; if (depth === 1 && value && key === "id") { try { id = JSON.parse(`"${text}"`); } catch { /* not an id we take */ } } continue; }
          if (depth === 1 && text.length < 1300) text += c;
        } else if (c === '"') { inText = true; if (depth === 1) text = ""; }
        else if (c === "{" || c === "[") depth++;
        else if (c === "}" || c === "]") { if (depth-- === 1) endValue(); }
        else if (depth !== 1) continue;
        else if (c === ":") { key = text; value = true; }
        else if (c === ",") endValue();
        else if (value && /[-\d]/.test(c) && number.length < 20) number += c;
      }
    },
  };
}

export function server(desk = OWNER) {
  const write = (/** @type {object | null} */ o) => { if (o) process.stdout.write(JSON.stringify(o) + "\n"); };
  /** @type {string[]} */
  let parts = [], size = 0, /** @type {ReturnType<typeof idFinder> | null} */ long = null;
  const add = (/** @type {string} */ s) => {
    size += s.length;
    if (!long && size <= MAX_LINE) { parts.push(s); return; }
    if (!long) { long = idFinder(); parts.forEach(long.feed); parts = []; }
    long.feed(s);
  };
  const line = () => {
    if (long) write(refuse(long.id, -32600, "message too large"));
    else { const text = parts.join("").trim(); if (text) void answer(desk, text).then(write); }
    parts = []; size = 0; long = null;
  };
  process.stdout.on("error", () => process.exit(0));
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (/** @type {string} */ chunk) => {
    let from = 0;
    for (let i; (i = chunk.indexOf("\n", from)) >= 0; from = i + 1) { add(chunk.slice(from, i)); line(); }
    if (from < chunk.length) add(chunk.slice(from));
  });
}
