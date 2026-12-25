// roxtra_live: publish a test build of an own private game and play it in the real Roblox app. The work is done by a program of its own
// on this PC, `live` (C:/Repos/live, PAGE.md); this only starts it and passes its answer on. The browser is asked for one thing: a ticket
// of the saved tester account that shall play.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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
  /** This folder is there while some chat has the browser switched to a tester account. */
  turn: join(tmpdir(), "roxtra-live-turn"),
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
  6: ["needs_ticket", "TICKET: this player's game is not on. See details."],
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

const dead = (/** @type {number} */ pid) => { try { process.kill(pid, 0); return false; } catch (e) { return e?.code !== "EPERM"; } };
/** One chat after the other: two that switch the browser at once would get each other's ticket. The file names who has the turn; however slow
 *  he is, he keeps it as long as his process lives. @template T @param {() => Promise<T>} run */
async function inTurn(run) {
  const end = Date.now() + 40_000, me = `${process.pid} ${randomUUID()}`, read = () => { try { return readFileSync(program.turn, "utf8"); } catch { return ""; } };
  for (;;) {
    try { writeFileSync(program.turn, me, { flag: "wx" }); break; } catch (e) { if (e?.code !== "EEXIST") throw e; }
    const age = Date.now() - (statSync(program.turn, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()), pid = parseInt(read(), 10);
    if (pid ? dead(pid) || age > 1_800_000 : age > 5000) rmSync(program.turn, { recursive: true, force: true }); // its chat was ended
    else if (Date.now() > end) throw Object.assign(new Error("Another chat is starting a player. Nothing was started. Try again."), { code: "busy" });
    else await new Promise((r) => setTimeout(r, 150));
  }
  try { return await run(); } finally { if (read() === me) rmSync(program.turn, { force: true }); }
}

/** One Roblox ticket (one use, one minute) of a saved account. The browser asks for it, as its Play button does, and is switched to the
 *  account and back for that. Never with the saved login from here: a login stays in its browser.
 *  The ticket is never returned to a chat, logged or written. @param {number} userId @param {number} placeId @param {any} bridge */
const ticketOf = (userId, placeId, bridge) => inTurn(async () => {
  const who = async () => (await bridge("accounts.list", {}))?.current?.userId, before = await who();
  if (!before) return fail("unknown_account", "The browser does not say which account is signed in, so it could not be switched back afterwards. Nothing was done. Sign in to Roblox there first.");
  let uri, wrong;
  try {
    if (before !== userId) await bridge("accounts.switch", { userId });
    uri = (await bridge("social.play", { action: "join_game", placeId }))?.uri;
  } catch (e) { wrong = failure(e); }
  // Asked also after a failure: a switch can be done and its answer lost
  const now = await who().catch(() => undefined);
  const back = now === before || await bridge("accounts.switch", { userId: before }).then(() => true, () => false);
  const ticket = decodeURIComponent(/\+gameinfo:([^+]+)/.exec(typeof uri === "string" ? uri : "")?.[1] ?? "");
  if (now !== userId) wrong ??= fail("wrong_account", "The browser was no longer signed in as this player when it had the ticket. Nothing was started.");
  if (!/^[!-~]{16,8192}$/.test(ticket)) wrong ??= fail("no_ticket", "The browser gave no ticket for this account. Nothing was started.");
  return { ...(wrong ?? { ticket }), warning: back ? "" : "The browser may still be signed in as this player: switch it back with roxtra_account_switch." };
});
const failure = (/** @type {any} */ e) => fail(typeof e?.code === "string" ? e.code : "error", e?.message ?? "The browser gave no login.", e?.details);
/** Of a failure only the error's own text reaches the chat. @param {any} r @param {string} warning */
const warned = ({ warning: _, ...r }, warning) => !warning ? r : r.ok === false ? { ...r, error: `${r.error} ${warning}` } : { ...r, warning };

/** How often each player was stopped: a stop that comes while his ticket is on its way ends that start, too. @type {Map<string, number>} */
const stops = new Map(), stopsOf = (/** @type {string} */ id) => (stops.get(id) ?? 0) + (stops.get("all") ?? 0);

/** Plays; when this player's game is not on yet, once more with a ticket in front of the job. */
async function play(exe, call, a, bridge) {
  const before = stopsOf(call[1]);
  const r = await runLive(exe, call, program.callMs, a.job);
  if (!a.player || r.code !== "needs_ticket") return r;
  let t; try { t = await ticketOf(Number(call[1]), a.placeId, bridge); } catch (e) { return failure(e); }
  if (!t.ticket) return warned(t, t.warning);
  if (stopsOf(call[1]) !== before) return warned(fail("stopped", "Stopped before the game was opened. Nothing was started."), t.warning);
  const [as, id, ...rest] = call, answer = await runLive(exe, [as, id, "--ticket", ...rest], program.callMs, `${t.ticket}\n${a.job}`);
  return warned(JSON.parse(JSON.stringify(answer).replaceAll(t.ticket, "[ticket]")), t.warning);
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
  let call = { do: ["do", String(a.placeId)], publish_and_play: ["do", String(a.placeId)], wait: ["wait"], stop: ["stop", ...(a.all ? ["all"] : [])], log: ["log", ...(a.all ? ["all"] : [])], shot: ["shot", ...(a.file ? [resolve(a.file)] : [])] }[a.action];
  const plays = call?.[0] === "do";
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
  if (a.action === "stop") { const who = a.all ? "all" : call[1] ?? "app"; stops.set(who, (stops.get(who) ?? 0) + 1); }
  const r = plays ? await play(exe, call, a, bridge) : await runLive(exe, call, program.callMs);
  if (r.next && a.player) r.next = `Not done yet, it goes on: call {"action":"wait","player":${JSON.stringify(a.player)}}.`;
  if (!publish) return r;
  return r.ok === false ? { ...r, error: `Published, but: ${r.error}`, details: { ...r.details, published } } : { ...r, published };
}

const ABOUT = `Play your own private game in the real Roblox app on this PC (Windows), out of sight, and control the player with a job. publish (file .rbxl, placeId) puts a test helper into a copy of the place and publishes that as the live version: live itself refuses every game that is not private, so never use it for a release. do (placeId, job) starts the game if needed and runs the job. publish_and_play does both; a failed publish plays nothing. wait goes on with a job that answered WAIT (not done after 50 s). log (all:true adds Roblox's own lines) is the F9 console, shot (file .png) a picture now, stop closes the game (all:true: every player's). The game stays open up to 10 minutes for the next call. dryRun shows the calls and runs nothing.
player names a saved tester account (roxtra_accounts_list) that plays; without it the Roblox app's own account does. Several players run side by side, each with its own game, job, log and pictures, also while the owner plays: send one call for each in the same turn, with player in every call. In --@ server code, player is that job's own player. Your saved accounts must be unlocked, and a private game must let the account in: roxtra_collaborators grants {"action":"Play","subjectType":"User","subjectId":its userId}. To open a player's game the browser is switched to that account for a second or two, and back.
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
