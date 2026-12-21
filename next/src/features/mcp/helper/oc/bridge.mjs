// The chat's side of the pipe: one call to the browser, and local files sent ahead in pieces.
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import net from "node:net";
import { BRIDGE_MAX, KINDS, inspectFile } from "./file.mjs";
import { isObj, readBridge } from "./state.mjs";

const RPC_MS = 210_000, MAX_REPLY = 2 * 1024 * 1024, MAX_CALL = 1024 * 1024;
const OFF = "ROXTRA live bridge is not connected. Open the ROXTRA toolbar panel and click Connect MCP.";
const MAYBE = "A write may still have run: check before retrying.";
/** @typedef {{ok: boolean, code?: string, error?: string, data?: any, details?: unknown, unsent?: true}} Reply */
/** @returns {Reply} */
export const fail = (/** @type {string} */ code, /** @type {string} */ error, /** @type {unknown} */ details) => ({ ok: false, code, error, ...(details !== undefined ? { details } : {}) });

/** bridge.json, kept while it works. @type {ReturnType<typeof readBridge>} */
let known = null;
/** One call. `unsent` on the answer: nothing reached the browser. @param {string} op @param {object} params @returns {Promise<Reply>} */
export async function callBridge(op, params = {}, ms = RPC_MS) {
  const kept = known, r = await once(known ??= readBridge(), op, params, ms);
  if (!kept || !r.unsent) return r;
  return once(known = readBridge(), op, params, ms); // the browser was started again: the file has the new pipe
}
/** @param {typeof known} b @param {string} op @param {object} params @param {number} ms @returns {Promise<Reply>} */
function once(b, op, params, ms) {
  if (!b) return Promise.resolve({ ...fail("not_connected", OFF), unsent: true });
  const line = JSON.stringify({ id: randomBytes(12).toString("hex"), token: b.token, op, params }) + "\n";
  if (Buffer.byteLength(line) > MAX_CALL) return Promise.resolve(fail("too_large", "This call is over 1 MB, more than the browser takes at once. Nothing was sent."));
  return new Promise((resolve) => {
    let sent = false, size = 0;
    /** @type {string[]} */
    const parts = [];
    const sock = net.connect(b.pipe);
    const end = (/** @type {Reply} */ r) => { clearTimeout(timer); sock.destroy(); resolve(r); };
    // Before the connection stands nothing was sent. After that the call may have run, whatever happens to the answer.
    const lost = () => end(sent ? fail("aborted", `The ROXTRA live bridge closed before it answered. ${MAYBE}`) : { ...fail("not_connected", OFF), unsent: true });
    const timer = setTimeout(() => end(fail("timeout", `ROXTRA live bridge timed out. ${MAYBE}`)), ms);
    sock.setEncoding("utf8");
    sock.on("connect", () => { sent = true; sock.write(line); });
    sock.on("error", lost); sock.on("close", lost);
    sock.on("data", (/** @type {string} */ chunk) => {
      const i = chunk.indexOf("\n");
      parts.push(i < 0 ? chunk : chunk.slice(0, i)); size += chunk.length;
      if (i < 0) { if (size > MAX_REPLY) end(fail("too_large", "bridge reply too large")); return; }
      let m; try { m = JSON.parse(parts.join("")); } catch { m = null; }
      end(read(m));
    });
  });
}
/** The host's own answers have no code (0.8.0) or a bare word. @param {any} m @returns {Reply} */
function read(m) {
  if (!isObj(m)) return fail("bad_reply", "bad bridge reply");
  if (m.ok === false) switch (m.error) {
    case "unauthorized": return { ...fail("not_connected", OFF), unsent: true };
    case "timeout": return fail("timeout", `ROXTRA live bridge timed out. ${MAYBE}`);
    case "disconnected": return fail("aborted", `The ROXTRA live bridge was disconnected before it answered. ${MAYBE}`);
    case "message too large": return fail("too_large", "This call is over 1 MB, more than the browser takes at once. Nothing was sent.");
  }
  return /** @type {Reply} */ (m);
}

const PIECE = 512 * 1024; // about 700 KB as base64: Chrome takes 1 MB per message
/** Checks a file and gives it to the browser, which then knows it by id. @param {string} path @param {string} kind
 *  @returns {Promise<Reply & {file?: object, warnings?: string[]}>} */
async function stageFile(path, kind) {
  let info;
  try { info = await inspectFile(path, Object.hasOwn(KINDS, kind) ? kind : "Image"); } catch (e) { return fail(/** @type {any} */ (e).code ?? "bad_file", /** @type {Error} */ (e).message); }
  if (info.size > BRIDGE_MAX) return fail("file_too_large", `${info.name} is over 20 MB, the most one cookie upload carries. Use the Open Cloud (API key) action for bigger files.`);
  const bytes = readFileSync(info.path), fileId = randomBytes(12).toString("hex"), count = Math.ceil(bytes.length / PIECE);
  if (bytes.length !== info.size) return fail("bad_file", `${info.name} changed while it was read. Try again.`);
  for (let index = 0; index < count; index++) {
    const r = await callBridge("file.chunk", { fileId, index, count, data: bytes.subarray(index * PIECE, (index + 1) * PIECE).toString("base64") }, 30_000);
    if (r.ok !== true) { void callBridge("file.drop", { fileId }, 2000); return fail(r.code ?? "error", `File transfer to the browser failed: ${r.error ?? "no answer"}`); }
  }
  const { name, mime, size, sha256, width, height, warnings } = info;
  return { ok: true, file: { fileId, name, mime, size, sha256, ...(width ? { width, height } : {}) }, warnings };
}
/** Runs a tool's op in the browser. A path in `file` goes ahead. @param {any} def @param {string} op @param {any} params @returns {Promise<Reply>} */
export async function runInBrowser(def, op, params) {
  if (typeof params.file !== "string" || !def.schema.properties.file) return callBridge(op, params);
  const st = await stageFile(params.file, def.fileKind?.(params) ?? params.assetType);
  if (!st.ok) return st;
  const r = await callBridge(op, { ...params, file: st.file });
  return st.warnings?.length && r.ok === true && isObj(r.data) ? { ...r, data: { ...r.data, fileWarnings: st.warnings } } : r;
}
