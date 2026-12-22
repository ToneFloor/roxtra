// The native messaging host "com.roxtra.roles": the browser starts it and talks in frames (4-byte length + JSON). It opens one local pipe,
// passes calls from chats on to the browser, and the browser's answers back. Only origins in native-host.json, which the installer writes.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Bad, parseSnapshot } from "../agent.mjs";
import { guestNames } from "./guests-file.mjs";
import { HOST_FILE, connect, disconnect, inLink, isObj, link, linkExists, load, onlyKeys, quietRm, readBridge, replaceFile, status } from "./state.mjs";

const MAX_FRAME = 2 * 1024 * 1024, MAX_LINE = 1024 * 1024; // Chrome takes at most 1 MB per message to the extension
const RPC_MS = 210_000; // calls may wait behind an account switch, so this is well past the worker's own 105 s

/** @typedef {{link: string, pipe: string, token: string, server: net.Server, socks: Set<net.Socket>, file: string | null}} Bridge */
/** @type {Bridge | null} */
let bridge = null;
/** Calls the browser has and did not answer yet. @type {Map<string, {sock: net.Socket, timer: NodeJS.Timeout}>} */
const pending = new Map();

/** @param {unknown} o */
function send(o) {
  const body = Buffer.from(JSON.stringify(o)), head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  try { process.stdout.write(Buffer.concat([head, body])); } catch { /* the browser went away */ }
}
/** @param {net.Socket} sock @param {unknown} o */
const reply = (sock, o) => { try { sock.end(JSON.stringify(o) + "\n"); } catch { /* the chat went away */ } };
/** @param {string} id */
function take(id) { const e = pending.get(id); if (e) { clearTimeout(e.timer); pending.delete(id); } return e; }

// ── the pipe, for chats ──
/** One connection carries one call. @param {string} token @param {net.Socket} sock @param {string} line @returns {string | null} what is wrong */
function call(token, sock, line) {
  let m; try { m = JSON.parse(line); } catch { return "bad request"; }
  if (!isObj(m)) return "bad request";
  const got = Buffer.from(typeof m.token === "string" ? m.token : ""), want = Buffer.from(token);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return "unauthorized";
  if (m.op === "__ping") { reply(sock, { ok: true, data: { live: true, pid: process.pid } }); return null; }
  const short = (/** @type {unknown} */ v, /** @type {number} */ max) => typeof v === "string" && v.length > 0 && v.length <= max;
  if (!short(m.id, 200) || !short(m.op, 100) || pending.has(m.id)) return "bad request";
  const id = m.id;
  pending.set(id, { sock, timer: setTimeout(() => { if (take(id)) reply(sock, { ok: false, code: "timeout", error: "timeout" }); }, RPC_MS) });
  const { op } = m; // a guest who is cut off: the browser starts nothing more for them
  sock.on("close", () => { if (pending.get(id)?.sock !== sock) return; take(id); if (op === "guest") send({ type: "rpc", id: `${id}-gone`, op: "guest.gone", params: { id } }); });
  send({ type: "rpc", id, op: m.op, params: m.params ?? {} });
  return null;
}
/** @param {Bridge} b @param {net.Socket} sock */
function onChat(b, sock) {
  b.socks.add(sock);
  sock.on("error", () => {});
  sock.on("close", () => b.socks.delete(sock));
  /** @type {Buffer[]} */
  const parts = [];
  let size = 0, over = false;
  sock.on("data", (/** @type {Buffer} */ chunk) => {
    if (over) return;
    const end = chunk.indexOf(10), part = end < 0 ? chunk : chunk.subarray(0, end);
    parts.push(part); size += part.length;
    if (end < 0 && size <= MAX_LINE) return;
    over = true;
    const wrong = size > MAX_LINE ? "message too large" : call(b.token, sock, Buffer.concat(parts).toString("utf8"));
    if (wrong) reply(sock, { ok: false, error: wrong });
  });
}

/** Where chats reach us, and what to delete afterwards. Our number is in the name: a helper that is still closing must not take away the socket
 *  of the one that follows it. @param {string} l @returns {{pipe: string, file: string | null}} */
function place(l) {
  if (process.platform === "win32") return { pipe: `\\\\.\\pipe\\roxtra-mcp-${l}-${process.pid}`, file: null };
  const pipe = inLink(l, `bridge-${process.pid}.sock`), dir = dirname(pipe);
  for (const f of readdirSync(dir)) if (f.endsWith(".sock")) quietRm(join(dir, f)); // left by a crash or a reboot
  if (Buffer.byteLength(pipe) < 104) return { pipe, file: pipe };
  const file = mkdtempSync(join(tmpdir(), "roxtra-")); // the system takes no longer path
  return { pipe: join(file, "s"), file };
}
const drop = (/** @type {string} */ file) => { try { rmSync(file, { recursive: true, force: true }); } catch { /* already gone */ } };

/** @param {string} l */
async function openBridge(l) {
  const { pipe, file } = place(l);
  /** @type {Bridge} */
  const b = { link: l, pipe, token: randomBytes(32).toString("hex"), server: net.createServer((s) => onChat(b, s)), socks: new Set(), file };
  try {
    await new Promise((done, failed) => { b.server.once("error", failed).listen(pipe, () => { b.server.off("error", failed); done(null); }); });
    b.server.on("error", () => {});
    if (file) chmodSync(pipe, 0o600);
    announce(b);
  } catch (e) { b.server.close(() => {}); if (file) drop(file); throw e; }
  bridge = b;
}
/** Tells chats where the pipe is. @param {Bridge} b */
const announce = (b) => replaceFile(inLink(b.link, "bridge.json"), { pipe: b.pipe, token: b.token, pid: process.pid, startedAt: new Date().toISOString() });

/** @param {boolean} forget also take bridge.json away, if it is still ours */
async function closeBridge(forget) {
  const waiting = new Set();
  for (const [id, { sock }] of [...pending]) { take(id); waiting.add(sock); reply(sock, { ok: false, code: "aborted", error: "disconnected" }); }
  const b = bridge; bridge = null;
  if (!b) return;
  for (const s of b.socks) if (!waiting.has(s)) s.destroy();
  if (forget) { const now = readBridge(b.link); if (!now || now.pid === process.pid) quietRm(inLink(b.link, "bridge.json")); }
  if (b.file) drop(b.file);
  await new Promise((done) => { const t = setTimeout(done, 300); b.server.close(() => { clearTimeout(t); done(null); }); }); // a chat that never closes does not hold us
  for (const s of b.socks) s.destroy();
}

// ── the browser's requests ──
/** The people this account is shared with: they can use it whenever the browser is connected. */
const shared = () => { const guests = guestNames(); return guests.length ? { guests } : {}; };
/** Each gives the answer, or throws the text of the refusal. @type {Record<string, (m: any) => object | Promise<object>>} */
const OPS = {
  status: () => ({ ...status(), ...shared() }),
  ping: () => ({ ok: true, pong: true }),
  connect() { try { return status(connect()); } catch { throw "could not connect"; } },
  async hello() {
    try {
      const st = connect();
      if (bridge && bridge.link !== st.link) await closeBridge(false);
      if (!bridge) await openBridge(st.link);
      return { ...status(), ...shared(), live: true };
    } catch { throw "could not connect"; }
  },
  async disconnect() {
    if (!disconnect()) { // still there: so is the bridge, and chats must find it
      if (bridge && linkExists(bridge.link)) try { announce(bridge); } catch { /* the answer says it failed */ }
      throw "could not disconnect";
    }
    await closeBridge(false);
    return { ...status(null), ...shared() };
  },
  share({ snapshot }) {
    const l = link(); if (!l) throw "not connected";
    let report;
    try { report = parseSnapshot(JSON.stringify(snapshot ?? null)); } catch (e) { throw e instanceof Bad ? `invalid report: ${e.message}` : "invalid report"; }
    try { replaceFile(inLink(l, "report.json"), report); } catch { throw link() === l ? "could not save" : "not connected"; }
    return status({ link: l, report });
  },
};
/** @param {any} m @returns {Promise<object | null>} null: no answer */
async function answer(m) {
  if (!isObj(m) || typeof m.op !== "string") return { ok: false, error: "bad request" };
  const { op, reqId } = m;
  if ("reqId" in m && (typeof reqId !== "string" || !reqId || reqId.length > 100)) return { ok: false, error: "bad request" };
  if (op === "rpc_result") {
    const e = typeof m.id === "string" && onlyKeys(m, ["op", "id", "ok", "data", "error", "code", "details"]) ? take(m.id) : null;
    if (e) reply(e.sock, m.ok === true ? { ok: true, data: m.data }
      : { ok: false, error: typeof m.error === "string" ? m.error : "rpc failed", ...(m.code ? { code: m.code } : {}), ...(m.details !== undefined ? { details: m.details } : {}) });
    return null;
  }
  const tag = reqId ? { reqId } : {};
  if (!Object.hasOwn(OPS, op)) return { ok: false, error: "unknown op", ...tag };
  if (!onlyKeys(m, ["op", "reqId", ...(op === "share" ? ["snapshot"] : [])])) return { ok: false, error: "bad request", ...tag };
  try { return { ...await OPS[op]?.(m), ...tag }; }
  catch (e) { return { ok: false, error: typeof e === "string" ? e : "could not save", ...tag }; }
}

/** @param {string[]} args the caller's origin, then on Windows --parent-window=N. Anything else gets no answer at all. */
export function native([origin, ...rest]) {
  let allowed = false;
  try {
    const m = JSON.parse(readFileSync(HOST_FILE, "utf8"));
    allowed = /^chrome-extension:\/\/[a-p]{32}\/$/.test(origin ?? "") && m.name === "com.roxtra.roles" && m.allowed_origins.includes(origin) && rest.length <= 1 && rest.every((a) => /^--parent-window=\d{1,20}$/.test(a));
  } catch { /* not installed */ }
  if (!allowed) { process.stderr.write("roxtra: caller not allowed\n"); process.exitCode = 1; return; }
  process.stdout.on("error", () => process.exit(0));
  let buf = Buffer.alloc(0), order = Promise.resolve();
  const then = (/** @type {() => Promise<void>} */ run) => { order = order.then(run).catch(() => {}); };
  process.stdin.on("data", (/** @type {Buffer} */ chunk) => {
    buf = Buffer.concat([buf, chunk]);
    while (buf.length >= 4) {
      const n = buf.readUInt32LE(0);
      if (n > MAX_FRAME) { send({ ok: false, error: "message too large" }); process.stdin.destroy(); process.exitCode = 1; return; }
      if (buf.length < 4 + n) return;
      const text = buf.toString("utf8", 4, 4 + n); buf = buf.subarray(4 + n);
      then(async () => {
        let m; try { m = JSON.parse(text); } catch { m = null; }
        const r = await answer(m); if (r) send(r);
      });
    }
  });
  let closed = false;
  for (const e of ["end", "close"]) process.stdin.on(e, () => { if (!closed) { closed = true; then(() => closeBridge(true)); } });
}
