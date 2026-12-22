#!/usr/bin/env node
// The owner's command, on the server: let somebody use the one Roblox account that is signed in there, from their own chat app, over SSH.
// They get a key line in authorized_keys that can start one program and nothing else. guests.json says what that program lets them do.
import { spawnSync } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import net from "node:net";
import { homedir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { callBridge } from "./oc/bridge.mjs";
import { NAME, readGuests } from "./oc/guests-file.mjs";
import { newest, recordFile } from "./oc/record.mjs";
import { isObj } from "./oc/state.mjs";
import { OPEN, SWITCHES } from "./tools/guest.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const USAGE = `Share the Roblox account of this server's browser with somebody, without giving them its login.

  node guests.mjs add [name]      asks for what is missing, shows what they will be able to do, and waits for your yes
       --key "ssh-ed25519 AAAA..."  their public SSH key
       --allow trades,selling       turn on more (see below). Each add replaces the earlier choice
       --robux 500                  Robux they may spend a day (0 unless you set it)
       --account 123 --host server.example --port 22
  node guests.mjs list            who has access, what is on, what they did last, and the file with all of it
  node guests.mjs remove <name>   ends the access and cuts open connections

Off unless you turn it on with --allow:
${Object.entries(SWITCHES).map(([k, v]) => `  ${k.padEnd(10)}${v}`).join("\n")}
`;
class Refused extends Error {}
const stop = (/** @type {string} */ why) => { throw new Refused(why); };

// ── the key ──
const TYPES = ["ssh-ed25519", "ssh-rsa", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384", "ecdsa-sha2-nistp521", "sk-ssh-ed25519@openssh.com", "sk-ecdsa-sha2-nistp256@openssh.com"];
/** The key's parts, the same for every way to write one key: SSH reads it with too many or too few "=", and a number with zeros in front.
 *  @param {string} data */
function partsOf(data) {
  const bytes = Buffer.from(data, "base64"), parts = [];
  for (let i = 0; i + 4 <= bytes.length;) { const n = bytes.readUInt32BE(i); parts.push(bytes.toString("hex", i + 4, i + 4 + n).replace(/^(?:00)+/, "")); i += 4 + n; }
  return parts.join(" ");
}
/** Type and key only, the key written anew: options in front and the comment behind never reach the file. @param {string} given */
export function checkKey(given) {
  const text = given.trim();
  if (/PRIVATE KEY/.test(text)) stop("That is a PRIVATE key. Nobody may ever send that one: they should make a new key, and send you the file that ends in .pub. Nothing changed.");
  if (/[\r\n\0]/.test(text)) stop("The key must be one line. Nothing changed.");
  const [type = "", data = ""] = text.split(/[ \t]+/);
  if (!TYPES.includes(type)) stop(`The key must start with its type, such as ssh-ed25519, with nothing in front. Nothing changed.`);
  const bytes = Buffer.from(data, "base64"), size = bytes.length > 4 ? bytes.readUInt32BE(0) : 0;
  if (bytes.toString("base64").replace(/=+$/, "") !== data.replace(/=+$/, "") || bytes.toString("latin1", 4, 4 + size) !== type || bytes.length < 4 + size + 32) stop("The key is not complete. Copy the whole line of the .pub file. Nothing changed.");
  return `${type} ${bytes.toString("base64")}`;
}

// ── files ──
/** In one step, for this user only. @param {string} file @param {string} text */
function save(file, text) {
  const to = existsSync(file) ? realpathSync(file) : file, tmp = `${to}.${process.pid}.tmp`;
  writeFileSync(tmp, text, { mode: 0o600 });
  renameSync(tmp, to);
}
const read = (/** @type {string} */ file) => existsSync(file) ? readFileSync(file, "utf8") : "";
const markOf = (/** @type {string} */ name) => ` roxtra-guest:${name}`;
const isOurs = (/** @type {string} */ line, /** @type {string} */ name) => line.startsWith('restrict,command="') && line.trimEnd().endsWith(markOf(name));
/** For /bin/sh. @param {string} s */
const quote = (s) => /^[\w/.:@+-]+$/.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`;

/** @typedef {{home: string, here: string, node: string, platform: string, uid: number | undefined, user: string, env: NodeJS.ProcessEnv, say(text: string): void, ask(question: string): Promise<string>, call: typeof callBridge, sshd(port: number): Promise<boolean>, cut(name: string): number}} World */
/** The key lines, with the guest's own one replaced or taken out. Everything else stays as it is. @param {World} w @param {string} name @param {string | null} line */
function keyLine(w, name, line) {
  const dir = join(w.home, ".ssh"), file = join(dir, "authorized_keys"), old = read(file);
  const kept = old.split("\n").filter((l) => !isOurs(l, name));
  while (kept.at(-1) === "") kept.pop();
  const text = [...kept, ...(line ? [line] : [])].map((l) => l + "\n").join("");
  if (text === old) return;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (existsSync(file)) { copyFileSync(file, `${file}.before-roxtra`); chmodSync(`${file}.before-roxtra`, 0o600); }
  save(file, text);
}
/** @param {World} w @param {import("./oc/guests-file.mjs").Guest[]} guests */
const saveGuests = (w, guests) => save(join(w.here, "guests.json"), JSON.stringify({ guests }, null, 2) + "\n");

// ── what is there ──
/** @param {World} w */
function checkPlace(w) {
  if (w.platform === "win32") stop("Sharing works from a Linux or macOS server only.");
  if (w.uid === 0) stop("You are root. Run this as the user whose browser runs ROXTRA.");
  if (!existsSync(join(w.here, "native-host.json"))) stop(`ROXTRA's helper is not installed in this folder. Run install-mcp.mjs first (README: On a server), then: node ${join(w.home, ".local/share/Roxtra/MCP/guests.mjs")}`);
  if (w.uid !== undefined && statSync(w.here).uid !== w.uid) stop("This helper belongs to another user. Run this as the user whose browser runs ROXTRA.");
}
/** Who is signed in to the browser. @param {World} w @returns {Promise<{id: number, name: string}>} */
async function signedIn(w) {
  const r = await w.call("users.get", {}, 30_000), d = isObj(r.data) ? r.data : {}, id = Number(d.id ?? d.userId);
  if (r.ok === true && Number.isSafeInteger(id) && id > 0) return { id, name: String(d.name ?? d.username ?? "") };
  if (r.code === "not_connected") stop("ROXTRA's browser does not answer. Is it running, and did you press Connect MCP in ROXTRA's popup? (README: On a server) Nothing changed.");
  const a = await w.call("accounts.list", { check: false }, 30_000), s = isObj(a.data) ? a.data : {};
  if (r.code === "locked" || s.pendingRecovery === true) stop("ROXTRA's saved accounts are locked. Unlock them first, from your own chat or in the account switcher. Nothing changed.");
  return stop(`The browser is not signed in to Roblox. Sign in there first (README: On a server). Nothing changed.${r.error ? ` It said: ${r.error}` : ""}`);
}

const OK_HOST = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$|^[0-9a-fA-F:]{2,39}$/;
/** @param {World} w @param {Record<string, string>} o @param {string | undefined} given */
async function add(w, o, given) {
  const me = await signedIn(w);
  const name = given ?? (await w.ask("A short name for them (small letters, digits, - and _): ")).trim();
  if (!NAME.test(name)) stop("The name takes small letters, digits, - and _, 32 at most. Nothing changed.");
  const account = o.account === undefined ? me.id : Number(o.account);
  if (account !== me.id) stop(`The browser is signed in to ${me.name} (${me.id}), not to ${o.account}. Nothing changed.`);
  const robux = o.robux === undefined ? 0 : /^\d{1,9}$/.test(o.robux) ? Number(o.robux) : stop("--robux takes a whole number. Nothing changed.");
  const allow = [...new Set((o.allow ?? "").split(",").map((k) => k.trim()).filter(Boolean))], odd = allow.find((k) => !Object.hasOwn(SWITCHES, k));
  if (odd !== undefined) stop(`There is no "${odd}" to turn on. You can turn on: ${Object.keys(SWITCHES).join(", ")}. Nothing changed.`);
  const [, , ip, sshPort] = (w.env.SSH_CONNECTION ?? "").split(" "), port = Number(o.port ?? sshPort ?? 22);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) stop("--port takes a number from 1 to 65535. Nothing changed.");
  if (!await w.sshd(port)) stop(`No SSH server answers on port ${port} of this computer. Install one (sudo apt-get install -y openssh-server), or give its port with --port. Nothing changed.`);
  const guests = readGuests(join(w.here, "guests.json")), known = guests.some((g) => g.name === name);

  const key = checkKey(o.key ?? await w.ask("Their public SSH key, one line that starts with ssh-: "));
  const mine = partsOf(key.split(" ")[1] ?? "");
  const others = ["authorized_keys", "authorized_keys2"].flatMap((f) => read(join(w.home, ".ssh", f)).split("\n")).filter((l) => !isOurs(l, name) && l.split(/\s+/).some((word) => word.length > 40 && partsOf(word) === mine));
  if (others.length) stop("This key can already sign in to this server, so their limits would not hold. Take its line out of ~/.ssh/authorized_keys, or ask them for a new key. Nothing changed.");
  const host = o.host ?? ((await w.ask(`The address of this server, as they reach it${ip ? ` [${ip}]` : ""}: `)).trim() || ip || "");
  if (!OK_HOST.test(host)) stop("That is not an address, such as server.example or 203.0.113.5. Nothing changed.");
  if (/["\\\r\n]/.test(w.node + w.here)) stop(`The folder ${w.here} has a character in its name that does not work here. Nothing changed.`);

  const off = Object.keys(SWITCHES).filter((k) => !allow.includes(k));
  w.say(`
${known ? "Change what" : "From now on"} "${name}" ${known ? "can do" : "can act"} as ${me.name} (${me.id}), from their own computer.

They can   look at everything this account sees on Roblox: communities, games, money, trades
${Object.keys(OPEN).map((k) => `           ${k}\n`).join("")}           spend ${robux ? `up to ${robux} Robux a day` : "no Robux"}
${allow.map((k) => `           ${SWITCHES[k]}\n`).join("")}
Off        ${off.length ? `${off.join(", ")}\n           (turn on with --allow ${off[0]})` : "nothing: you turned everything on"}
Never      see the login, switch accounts, use API keys, read files here, cash out, change the password,
           2-step, privacy or who owns a community

Roblox sees all of it as you. Do you know this person outside of a chat? If somebody asked you to run this, stop here.
`);
  if ((await w.ask('Type "yes" to share the account: ')).trim().toLowerCase() !== "yes") stop("Not shared. Nothing changed.");

  // First the limits, then the key: at no moment does a key work without its limits.
  saveGuests(w, [...guests.filter((g) => g.name !== name), { name, account, robuxPerDay: robux, allow }]);
  keyLine(w, name, `restrict,command="/usr/bin/env -i ${quote(w.node)} ${quote(join(w.here, "mcp.mjs"))} --guest ${name}" ${key}${markOf(name)}`);
  if (known) w.cut(name);
  const args = ["-T", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=accept-new", "-o", "ServerAliveInterval=30", ...(port === 22 ? [] : ["-p", String(port)]), `${w.user}@${host}`];
  w.say(`
Done. Send them this. It holds no secret, and works only with their key.
For any chat app that takes MCP servers, on Windows, macOS or Linux:

${JSON.stringify({ mcpServers: { "roxtra-shared": { command: "ssh", args } } }, null, 2)}

Or in Claude Code:  claude mcp add --scope user roxtra-shared -- ssh ${args.join(" ")}

End it any time:    node ${join(w.here, "guests.mjs")} remove ${name}
`);
}

/** @param {World} w */
async function list(w) {
  const guests = readGuests(join(w.here, "guests.json"));
  if (!guests.length) return w.say("Nobody has access.\n");
  let live = true;
  for (const g of guests) {
    const file = recordFile(g.name, w.here), did = newest(g.name, w.here, 10);
    const r = await w.call("guest", { guest: g, op: "guest.status", params: {} }, 30_000), d = isObj(r.data) ? r.data : null;
    w.say(`${g.name}: account ${g.account}, ${g.robuxPerDay} Robux a day${d ? ` (${d.robuxSpentToday} spent today)` : ""}
  on:  ${g.allow.join(", ") || "nothing extra"}
  off: ${Object.keys(SWITCHES).filter((k) => !g.allow.includes(k)).join(", ") || "nothing"}
${d?.problem ? `  not working now: ${d.problem}\n` : ""}  ${did.length ? `changes and refused calls, newest first (all of them: ${file}):` : "has changed nothing yet"}
${did.map((e) => `  ${e.t}  ${e.tool}  ${e.cut ?? JSON.stringify(e.args ?? {})}  ${e.result}${e.why ? `: ${e.why}` : ""}\n`).join("")}`);
    if (r.code === "not_connected") live = false;
  }
  w.say(live ? "ROXTRA is connected: these people can use the account now.\n" : "ROXTRA is not connected now. As soon as it connects again, these people can use the account again. To end that: node guests.mjs remove <name>\n");
}
/** @param {World} w @param {string | undefined} name */
function remove(w, name) {
  if (!name) return stop("Whose access? node guests.mjs remove <name>");
  if (!NAME.test(name)) stop("That is not a name of a guest. See: node guests.mjs list");
  const file = join(w.here, "guests.json"), marked = read(join(w.home, ".ssh", "authorized_keys")).split("\n").some((l) => isOurs(l, name));
  let guests; try { guests = readGuests(file); } catch { // a damaged list lets nobody in: it must not keep the key line alive
    keyLine(w, name, null); w.cut(name); return stop(`${name}'s key is removed. ${file} is damaged, so nobody has access now. Delete it and add the others again.`);
  }
  const known = guests.some((g) => g.name === name);
  if (known) saveGuests(w, guests.filter((g) => g.name !== name)); // from here on every call is refused, also on open connections
  keyLine(w, name, null);
  const n = w.cut(name);
  w.say(known || marked || n ? `${name} has no access any more.${n ? ` Open connections cut: ${n}.` : ""}\n${existsSync(recordFile(name, w.here)) ? `What they did stays in ${recordFile(name, w.here)}\n` : ""}` : `There is no guest "${name}".\n`);
}

/** @param {string[]} argv @param {World} w */
export async function run(argv, w) {
  const [what, ...rest] = argv, /** @type {Record<string, string>} */ o = {}, /** @type {string[]} */ names = [];
  if (!what || !["add", "list", "remove"].includes(what)) return w.say(USAGE);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i] ?? "", flag = /^--(key|allow|robux|account|host|port)$/.exec(a)?.[1];
    if (!flag) { if (a.startsWith("-") || names.length || what === "list") stop(`I don't know "${a}".\n\n${USAGE}`); names.push(a); continue; }
    const value = rest[++i]; if (what !== "add" || value === undefined || o[flag] !== undefined) stop(`${a} needs one value, and works with add.`);
    o[flag] = /** @type {string} */ (value);
  }
  checkPlace(w);
  if (what === "add") await add(w, o, names[0]); else if (what === "list") await list(w); else remove(w, names[0]);
}

/** Ends the helpers that serve this guest, and with them their SSH connections. A chat that is cut off mid-call starts no new request (oc/host.mjs). */
function cut(/** @type {string} */ name) {
  const all = spawnSync("ps", ["-ww", "-U", String(process.getuid?.()), "-o", "pid=,args="], { encoding: "utf8" });
  const pids = (all.stdout ?? "").split("\n").filter((l) => l.trimEnd().endsWith(`mcp.mjs --guest ${name}`)).map((l) => Number.parseInt(l)).filter((n) => n > 1 && n !== process.pid);
  let n = 0;
  for (const pid of pids) try { process.kill(pid, "SIGKILL"); n++; } catch { /* it ended by itself */ }
  return n;
}
/** @param {number} port @returns {Promise<boolean>} */
const sshd = (port) => new Promise((done) => {
  const s = net.connect(port, "127.0.0.1"), end = (/** @type {boolean} */ ok) => { s.destroy(); done(ok); };
  s.setTimeout(5000, () => end(false)); s.on("error", () => end(false)); s.on("end", () => end(false)); s.on("data", (d) => end(d.toString("latin1").startsWith("SSH-")));
});

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  const lines = createInterface({ input: process.stdin }), next = lines[Symbol.asyncIterator]();
  try {
    await run(process.argv.slice(2), { home: homedir(), here: HERE, node: process.execPath, platform: process.platform, uid: process.getuid?.(), user: userInfo().username, env: process.env, call: callBridge, sshd, cut,
      say: (t) => { process.stdout.write(t); }, ask: async (q) => { process.stdout.write(q); return (await next.next()).value ?? ""; } });
  } catch (e) { process.stderr.write(`\n${e instanceof Refused ? e.message : `Not finished: ${e instanceof Error ? e.message : e}`}\n`); process.exitCode = 1; }
  lines.close();
}
