#!/usr/bin/env node
// Registers ROXTRA's helper with the browsers of this Linux or macOS user. Windows has install-mcp.ps1: same checks, same files.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const NAME = "com.roxtra.roles", FROM = dirname(fileURLToPath(import.meta.url));
const USAGE = "Usage: node install-mcp.mjs <extension id, or the folder you loaded in the browser> [--profile <the browser's --user-data-dir>] [--allow-root]";
/** Each browser's own folder, under ~/.config (Linux) or ~/Library/Application Support (macOS). */
const BROWSERS = {
  linux: ["google-chrome", "chromium", "BraveSoftware/Brave-Browser", "microsoft-edge", "vivaldi"],
  darwin: ["Google/Chrome", "Chromium", "BraveSoftware/Brave-Browser", "Microsoft Edge", "Vivaldi"],
};
/** Their commands on Linux. The snap versions are no help: a snap browser may not start a program outside itself. */
const COMMANDS = ["google-chrome", "chromium", "brave-browser", "microsoft-edge", "vivaldi"];
const NO_BROWSER = "\nWarning: no browser found that can use this. Install Chrome, Brave, Edge or Vivaldi from its .deb or .rpm (Debian's own chromium works too; a snap or Flatpak does not).\n";
class Refused extends Error {}

/** A browser names an unpacked extension after the folder it is in. @param {string} folder */
export const idOf = (folder) => createHash("sha256").update(realpathSync(folder)).digest("hex").slice(0, 32).replace(/./g, (c) => "abcdefghijklmnop".charAt(parseInt(c, 16)));
/** For /bin/sh. @param {string} s */
const quote = (s) => /^[\w/.:@+-]+$/.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`;
/** @param {string} file */
const json = (file) => { try { return JSON.parse(readFileSync(file, "utf8")); } catch { throw new Refused(`${file} can't be read. Nothing changed.`); } };

/** @param {string[]} args @returns {string} what to tell the user */
export function install(args, { platform = process.platform, home = homedir(), env = process.env, root = process.getuid?.() === 0, node = process.execPath, version = process.versions.node } = {}) {
  const names = BROWSERS[/** @type {"linux" | "darwin"} */ (platform)];
  if (!names) throw new Refused("This installer is for Linux and macOS. On Windows run install-mcp.ps1.");
  if (Number.parseInt(version) < 20) throw new Refused(`Node.js ${version} is too old: install version 20 or newer. Nothing changed.`);
  const rest = [...args], take = (/** @type {string} */ flag, n = 1) => { const i = rest.indexOf(flag); return i < 0 ? [] : rest.splice(i, n); };
  const allowRoot = take("--allow-root").length > 0, [flag, profile] = take("--profile", 2), [which] = rest;
  if (rest.length !== 1 || !which || (flag && !profile)) throw new Refused(USAGE);
  if (root && !allowRoot) throw new Refused("Don't run this as root: the browser and the helper should belong to a normal user. (--allow-root does it anyway.) Nothing changed.");
  const id = /^[a-p]{32}$/.test(which) ? which : existsSync(join(which, "manifest.json")) ? idOf(which) : null;
  if (!id) throw new Refused(`${which} is not an extension id (32 letters, a to p) and not a folder with a manifest.json (npm run build makes dist/chrome). Nothing changed.`);

  const top = join(home, ".local", "share", "Roxtra"), dir = join(top, "MCP"), launcher = join(dir, "roles.sh"), own = join(dir, "native-host.json"), origin = `chrome-extension://${id}/`;
  const config = platform === "darwin" ? join(home, "Library", "Application Support") : env.XDG_CONFIG_HOME || join(home, ".config");
  const places = [...names.map((n) => join(config, n)), ...(profile ? [resolve(profile)] : [])].map((d) => join(d, "NativeMessagingHosts", `${NAME}.json`));
  for (const file of places) if (existsSync(file) && json(file)?.path !== launcher) throw new Refused(`Another ROXTRA host is already registered in ${file}. Nothing changed.`);
  if (existsSync(own)) {
    const allowed = json(own)?.allowed_origins;
    if (allowed?.length !== 1 || allowed[0] !== origin) throw new Refused(`The installed helper belongs to a different extension (${allowed}). To move it to this one, delete ${own} first. Nothing changed.`);
  }

  // Every program here but this one; tweetnacl seals experience secrets. What the helper wrote itself (*.json, roxtra-mcp/) is never touched.
  const files = ["", "tools", "oc"].flatMap((d) => readdirSync(join(FROM, d)).filter((f) => f.endsWith(".mjs") && f !== "install-mcp.mjs").map((f) => join(d, f)));
  let nacl; try { nacl = dirname(createRequire(import.meta.url).resolve("tweetnacl/nacl-fast.js")); } catch { throw new Refused("Run npm ci first: tweetnacl is missing. Nothing changed."); }
  for (const f of files) if (spawnSync(node, ["--check", join(FROM, f)]).status !== 0) throw new Refused(`Cannot install ${f}. Nothing changed.`);

  for (const d of [top, dir]) { mkdirSync(d, { recursive: true, mode: 0o700 }); chmodSync(d, 0o700); } // the first holds the saved API keys
  for (const f of files) { mkdirSync(dirname(join(dir, f)), { recursive: true, mode: 0o700 }); copyFileSync(join(FROM, f), join(dir, f)); }
  cpSync(nacl, join(dir, "node_modules", "tweetnacl"), { recursive: true });
  writeFileSync(launcher, `#!/bin/sh\nexec ${quote(node)} ${quote(join(dir, "mcp.mjs"))} --native "$@"\n`);
  chmodSync(launcher, 0o700);
  const host = JSON.stringify({ name: NAME, description: "ROXTRA local MCP bridge", type: "stdio", path: launcher, allowed_origins: [origin] }, null, 2) + "\n";
  for (const file of [own, ...places]) { mkdirSync(dirname(file), { recursive: true, mode: 0o700 }); writeFileSync(file, host, { mode: 0o600 }); }

  const run = `${quote(node)} ${quote(join(dir, "mcp.mjs"))}`;
  const found = platform === "darwin" || (env.PATH ?? "").split(delimiter).some((d) => !d.startsWith("/snap/") && COMMANDS.some((c) => existsSync(join(d, c))));
  return `Installed for extension ${id}.
In the browser: ROXTRA's toolbar popup, Remote control, Connect MCP.
A chat on this computer starts:     ${run}
A chat on another computer starts:  ssh -T USER@THIS-SERVER ${run.includes("'") ? quote(run) : run}
In Claude Code, for example:        claude mcp add --scope user roxtra -- <one of these lines>
${found ? "" : NO_BROWSER}`;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.stdout.write(install(process.argv.slice(2))); } catch (e) { process.stderr.write((e instanceof Refused ? e.message : `Not finished: ${e instanceof Error ? e.message : e}`) + "\n"); process.exitCode = 1; }
}
