// roxtra_live: publish a test build of an own private game and play it in the real Roblox app. The work is done by a program of its own
// on this PC, `live` (C:/Repos/live, PAGE.md); this only starts it and passes its answer on. It signs its
// test players in by itself, each in a browser of its own: no login and no ticket passes through here.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, extname, join, resolve } from "node:path";
import { inspectFile } from "../oc/file.mjs";
import { BOOL, FILE, ID, STR, action, live, needs, obj } from "./shared.mjs";

/** Where `live` is and how long it may take; tests replace parts of it. */
export const program = {
  platform: process.platform,
  callMs: 60_000, // live itself answers WAIT after 50 s
  publishMs: 300_000,
  /** @type {string[]} In front of every argument: the tests' stand-in needs it. */
  first: [],
  /** Looked up here: Windows would also start a live.exe of the folder the chat works in. */
  find() {
    const { ROXTRA_LIVE, LOCALAPPDATA, PATH = "" } = process.env;
    const places = ROXTRA_LIVE ? [ROXTRA_LIVE] : [...(LOCALAPPDATA ? [join(LOCALAPPDATA, "live")] : []), ...PATH.split(delimiter).filter(Boolean)].map((d) => join(d, "live.exe"));
    return places.find((p) => existsSync(p));
  },
};

const fail = (code, error, details) => ({ ok: false, code, error, ...(details ? { details } : {}) });
/** Exit code -> the answer's code and what it means. 0 (OK) and 3 (WAIT) are no failures. */
const FAILS = {
  1: ["failed", "FAIL: the job's code or test failed, or live refused. See details."], 2: ["bad_params", "BAD: live did not understand the call. Nothing ran. See details."],
  4: ["busy", "BUSY: the owner's own Roblox is in the way, or another call of live is at work. See details, and try again later."], 5: ["broken", "BROKEN: Roblox failed, or the place has no helper in it: put it up with action publish. See details."],
  6: ["needs_login", "TICKET: this test player is not signed in. Ask the owner to run the command in details once."],
};

/** Runs live once. @param {string} exe @param {string[]} args @param {number} ms @param {string} [input] */
function runLive(exe, args, ms, input = "") {
  return new Promise((done) => {
    let out = "", err = "";
    const p = spawn(exe, [...program.first, ...args, "--json"], { windowsHide: true });
    const end = (answer) => { clearTimeout(timer); p.stdout?.destroy(); p.stderr?.destroy(); done(answer); };
    const timer = setTimeout(() => { p.kill(); end(fail("timeout", `live gave no answer in ${ms / 1000} s and was stopped. It may still have done its work: look with action log or wait before you repeat it.`)); }, ms);
    const read = () => {
      let said; try { said = JSON.parse(out); } catch { /* no answer */ }
      const good = said && typeof said === "object" && !Array.isArray(said), details = good ? said : { exitCode: p.exitCode, output: (out + err).slice(-2000) };
      if (FAILS[p.exitCode]) return end(fail(...FAILS[p.exitCode], details));
      if (!good || ![0, 3].includes(p.exitCode)) return end(fail("error", "live ended without an answer that can be read. See details.", details));
      end(p.exitCode === 3 ? { ...said, next: 'Not done yet, it goes on: call {"action":"wait"}.' } : said);
    };
    p.on("error", (e) => end(fail("error", `live could not be started: ${e.message}`)));
    p.on("close", read);
    p.on("exit", () => setTimeout(read, 1000)); // a game that live started can hold the pipes open: then "close" never comes
    p.stdin.on("error", () => { /* it ended without reading the job */ });
    p.stdout.setEncoding("utf8").on("data", (c) => { out += c; });
    p.stderr.setEncoding("utf8").on("data", (c) => { err += c; });
    p.stdin.end(input);
  });
}

/** The saved account an agent names. @param {string} player @param {any} bridge */
async function accountOf(player, bridge) {
  const { accounts = [] } = await bridge("accounts.list", { check: false }) ?? {};
  const one = accounts.find((x) => String(x.userId) === player || x.name?.toLowerCase() === player.toLowerCase());
  return one ? one.userId : fail("no_account", `No saved account is called ${player}. Saved: ${accounts.map((x) => x.name).join(", ") || "none"}.`);
}

/** @param {any} a @param {{bridge?: any}} [ctx] */
export async function liveRun(a, { bridge } = {}) {
  if (program.platform !== "win32") return fail("not_supported", "roxtra_live works on Windows only: it plays in the Roblox app of that PC. Nothing was done.");
  const exe = program.find();
  if (!exe) return fail("not_installed", "The program live is not on this PC, so nothing was done. Build it from C:/Repos/live and put it at %LOCALAPPDATA%/live/live.exe, or name it in ROXTRA_LIVE.");
  const publishes = a.action.startsWith("publish"), file = publishes ? await inspectFile(a.file, { exts: ["rbxl"], max: 100 * 1024 * 1024 }) : undefined;
  if (a.action === "shot" && a.file && extname(a.file).toLowerCase() !== ".png") return fail("bad_file", "file must end in .png: the picture is written there.");
  const publish = file && ["publish", file.path, String(a.placeId)];
  let call = { do: [String(a.placeId)], publish_and_play: [String(a.placeId)], wait: ["wait"], stop: ["stop", ...(a.all ? ["all"] : [])], log: ["log", ...(a.all ? ["all"] : [])], shot: ["shot", ...(a.file ? [resolve(a.file)] : [])] }[a.action];
  const plays = ["do", "publish_and_play"].includes(a.action);
  if (a.player !== undefined) {
    if (!call || a.action === "stop" && a.all) return fail("bad_params", `${a.action}${a.all ? " with all" : ""} is for all players: leave player out.`);
    const id = await accountOf(a.player, bridge); if (typeof id !== "number") return id;
    call = ["--as", String(id), ...call];
  }
  if (a.dryRun === true) return { dryRun: true, action: a.action, runs: [publish, call].filter(Boolean).map((args) => ["live", ...args]), ...(file ? { file: { name: file.name, size: file.size, sha256: file.sha256 }, note: "Not checked: whether the game is private. live asks Roblox when it publishes." } : {}), ...(plays ? { job: a.job } : {}) };
  let published;
  if (publish) {
    published = await runLive(exe, publish, program.publishMs);
    if (!call) return published;
    if (published.ok === false || published.next) return fail(published.code ?? "error", `The publish did not succeed, so nothing was played. ${published.error ?? "It is not done yet."}`, published.details ?? published);
  }
  const r = await runLive(exe, call, program.callMs, plays ? a.job : "");
  if (r.next && a.player) r.next = `Not done yet, it goes on: call {"action":"wait","player":${JSON.stringify(a.player)}}.`;
  if (!publish) return r;
  return r.ok === false ? { ...r, error: `Published, but: ${r.error}`, details: { ...r.details, published } } : { ...r, published };
}

const ABOUT = `Play your own private game in the real Roblox app on this PC (Windows), out of sight, and control the player with a job. publish (file .rbxl, placeId) puts a test helper into a copy of the place and publishes that as the live version: live itself refuses every game that is not private, so never use it for a release. do (placeId, job) starts the game if needed and runs the job. publish_and_play does both; a failed publish plays nothing. wait goes on with a job that answered WAIT (not done after 50 s). log (all:true adds Roblox's own lines) is the F9 console, shot (file .png) a picture now, stop closes the game (all:true: every player's). The game stays open up to 10 minutes for the next call. dryRun shows the calls and runs nothing.
A free test player plays; player names a certain one (a saved account, roxtra_accounts_list). Several players run side by side, each with its own game, job, log and pictures, also while the owner plays: send one call for each in the same turn, with player in every call. In --@ server code, player is that job's own player. A private game must let the account in: roxtra_collaborators grants {"action":"Play","subjectType":"User","subjectId":its userId}. The code needs_login: the owner has to sign that player in once, on this PC, with the command in the answer.
A job is lines that start with --@, run in order; the first error ends it. Luau stands on the line or under it; its return, print and errors come back. A failed assert fails the job.
--@ client until game.Players.LocalPlayer.PlayerGui:FindFirstChild("Menu") max=60s
--@ click "New Game"
--@ key W 2s measure
--@ server return workspace.Map:GetAttribute("Built")
--@ shot to=C:/tmp/start.png
Also: --@ type hello | --@ wait 3s | --@ mouse 300 -40 (turns the view) | --@ press MouseButton1 0.2s | --@ hover "Buy" | --@ tree Workspace.Map | --@ size 844x390 | --@ noerrors (fails if the game logged an error) | --@ shot of=Workspace.A. At the end of any line: max=60s (default 30s), try (its error ends nothing), measure (frame times). Luau runs at once: what comes later needs until.
Example {"action":"do","placeId":123,"job":"--@ key W 2s\\n--@ shot"}.`;

export const DEFS = [needs({ ...live("roxtra_live", "live", ABOUT,
  obj({ action: action("do", "wait", "log", "shot", "stop", "publish", "publish_and_play"), placeId: ID, player: { ...STR, maxLength: 40 }, job: { ...STR, maxLength: 4_000_000 }, file: FILE, all: BOOL, dryRun: BOOL }, ["action"])), run: liveRun },
{ do: ["placeId", "job"], publish: ["file", "placeId"], publish_and_play: ["file", "placeId", "job"] })];
export const HELP = [["Play your own game in the Roblox app", /^roxtra_live$/]];
