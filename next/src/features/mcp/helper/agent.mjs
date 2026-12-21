#!/usr/bin/env node
// Offline reader for ROXTRA "Agent JSON" role-compare snapshots (Configure page > Community tools > Roles). No network, no writes.
// Input is untrusted: every field is checked and re-projected; extra fields are dropped, role names are plain data.
import { readFileSync, realpathSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const HELP = `Usage: node agent.mjs <command> <file.json> [--from ROLE_ID --to ROLE_ID]

Reads a ROXTRA role-compare snapshot (kind "roxtra.roleCompare", version 1). Offline, read-only.

Commands:
  inspect <file>   Print the validated snapshot: takenAt, groupId, viewerId, from, to, roles.
  compare <file>   Print what changes from role "from" to role "to":
                   added (off -> on), removed (on -> off), unknown (not shown for one or both roles),
                   hidden (role ids with no visible permissions: null or empty), complete (true only when
                   added/removed cover every permission key in the file). Keys Roblox never sent are
                   not covered: complete is about this file, not the community.
  --from/--to      Role IDs to compare instead of the snapshot's own from/to (both must be in the file).
  --help           This text.

Output: one JSON object on stdout, exit 0. Errors: {"ok":false,"error":"..."} on stderr,
exit 1 for a bad file, exit 2 for bad usage.`;

export const MAX_BYTES = 1_000_000, MAX_KEYS = 500;
const KEY = /^[A-Za-z][A-Za-z0-9]{0,63}\.[A-Za-z][A-Za-z0-9]{0,63}$/;
export class Bad extends Error {}
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const id = (v, what) => { if (!Number.isSafeInteger(v) || v <= 0) throw new Bad(`${what} must be a positive integer`); return v; };

function role(r, i) {
  const at = `roles[${i}]`;
  if (!isObj(r)) throw new Bad(`${at} must be an object`);
  if (typeof r.name !== "string" || r.name.length > 100) throw new Bad(`${at}.name must be a string of at most 100 characters`);
  if (!Number.isInteger(r.rank) || r.rank < 0 || r.rank > 255) throw new Bad(`${at}.rank must be an integer 0-255`);
  let permissions = null;
  if (r.permissions !== null) {
    if (!isObj(r.permissions)) throw new Bad(`${at}.permissions must be an object or null`);
    const keys = Object.keys(r.permissions);
    if (keys.length > MAX_KEYS) throw new Bad(`${at}.permissions has more than ${MAX_KEYS} keys`);
    permissions = {};
    for (const k of keys.sort()) {
      if (!KEY.test(k)) throw new Bad(`${at}.permissions has an invalid key`);
      if (typeof r.permissions[k] !== "boolean") throw new Bad(`${at}.permissions.${k} must be true or false`);
      permissions[k] = r.permissions[k];
    }
  }
  return { id: id(r.id, `${at}.id`), name: r.name, rank: r.rank, permissions };
}

export function parseSnapshot(text) {
  let s;
  try { s = JSON.parse(text.replace(/^\uFEFF/, "")); } catch { throw new Bad("not valid JSON"); }
  if (!isObj(s)) throw new Bad("top level must be an object");
  if (s.kind !== "roxtra.roleCompare") throw new Bad('kind must be "roxtra.roleCompare"');
  if (s.version !== 1) throw new Bad("unsupported version (this reader knows version 1)");
  if (typeof s.takenAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(s.takenAt) || Number.isNaN(Date.parse(s.takenAt)) || new Date(s.takenAt).toISOString().slice(0, 19) !== s.takenAt.slice(0, 19)) throw new Bad("takenAt must be an ISO UTC time");
  if (!Array.isArray(s.roles) || s.roles.length !== 2) throw new Bad("roles must hold exactly 2 roles");
  const roles = s.roles.map(role);
  if (roles[0].id === roles[1].id) throw new Bad("the 2 roles must have different ids");
  const from = id(s.from, "from"), to = id(s.to, "to");
  if (from === to || !roles.some((r) => r.id === from) || !roles.some((r) => r.id === to)) throw new Bad("from and to must be the 2 different role ids in roles");
  return { kind: s.kind, version: 1, takenAt: s.takenAt, groupId: id(s.groupId, "groupId"), viewerId: id(s.viewerId, "viewerId"), from, to, roles };
}

export function compare(snap, fromId = snap.from, toId = snap.to) {
  const A = snap.roles.find((r) => r.id === fromId), B = snap.roles.find((r) => r.id === toId);
  if (!A || !B || A === B) throw new Bad("--from and --to must be the 2 different role ids in the file");
  const keys = [...new Set([...Object.keys(A.permissions ?? {}), ...Object.keys(B.permissions ?? {})])].sort();
  const out = { added: [], removed: [], unknown: [], same: 0 };
  for (const k of keys) {
    const a = A.permissions?.[k], b = B.permissions?.[k];
    if (typeof a !== "boolean" || typeof b !== "boolean") out.unknown.push(k);
    else if (a === b) out.same++;
    else (b ? out.added : out.removed).push(k);
  }
  // null (Roblox hid them) and {} (nothing visible) both mean: nothing known about this role.
  const hidden = [A, B].filter((r) => !Object.keys(r.permissions ?? {}).length).map((r) => r.id);
  const brief = (r) => ({ id: r.id, name: r.name, rank: r.rank });
  return { ok: true, groupId: snap.groupId, viewerId: snap.viewerId, takenAt: snap.takenAt, from: brief(A), to: brief(B), ...out, hidden, complete: !hidden.length && !out.unknown.length };
}

function main(argv) {
  if (!argv.length || argv.includes("--help") || argv.includes("-h")) { console.log(HELP); return 0; }
  const [cmd, file, ...rest] = argv;
  const usage = (error) => { console.error(JSON.stringify({ ok: false, error })); return 2; };
  if (cmd !== "inspect" && cmd !== "compare") return usage(`unknown command "${String(cmd).slice(0, 40)}" (use inspect or compare)`);
  if (!file || file.startsWith("--")) return usage("missing <file.json>");
  const opt = {};
  for (let i = 0; i < rest.length; i += 2) {
    const [k, v] = [rest[i], rest[i + 1]];
    if (cmd !== "compare" || (k !== "--from" && k !== "--to") || !/^[1-9]\d{0,15}$/.test(v ?? "")) return usage("options: compare <file> --from ROLE_ID --to ROLE_ID");
    opt[k] = Number(v);
  }
  if (("--from" in opt) !== ("--to" in opt)) return usage("give both --from and --to");
  try {
    let text;
    try { if (statSync(file).size > MAX_BYTES) throw new Bad("file is larger than 1 MB"); text = readFileSync(file, "utf8"); }
    catch (e) { if (e instanceof Bad) throw e; throw new Bad(`cannot read file (${e.code ?? "error"})`); }
    const snap = parseSnapshot(text);
    console.log(JSON.stringify(cmd === "inspect" ? { ok: true, ...snap } : compare(snap, opt["--from"], opt["--to"])));
    return 0;
  } catch (e) {
    if (!(e instanceof Bad)) throw e;
    console.error(JSON.stringify({ ok: false, error: e.message }));
    return 1;
  }
}

// scripts/mcp.mjs imports the validator and diff: only run the CLI when this file is the entry point.
// realpath: a junction or symlink in the launch path must still count as this file.
let entry = ""; try { entry = realpathSync(process.argv[1] ?? ""); } catch { /* REPL or stdin */ }
if (entry === realpathSync(fileURLToPath(import.meta.url))) process.exitCode = main(process.argv.slice(2));
