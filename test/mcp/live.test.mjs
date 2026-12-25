// roxtra_live (scripts/tools/live.mjs) against a fake `live`: node itself, with a preload that notes its arguments and stdin and answers as told.
// No Roblox, no network, no browser. The real program starts on Windows only, so the platform is set here.
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { callTool } from "../../scripts/oc/call.mjs";
import { liveRun, program } from "../../scripts/tools/live.mjs";
import { runsBeside } from "../../scripts/tools/all.mjs";

const dir = mkdtempSync(join(tmpdir(), "rx-live-")), log = join(dir, "calls.log"), plan = join(dir, "plan.json"), place = join(dir, "my place & co.rbxl");
writeFileSync(place, "<roblox!");
writeFileSync(join(dir, "fake.mjs"), `import { appendFileSync, readFileSync } from "node:fs"; import { basename } from "node:path"; import { spawn } from "node:child_process";
const args = [basename(process.argv[1]), ...process.argv.slice(2)], plan = JSON.parse(readFileSync(${JSON.stringify(plan)}, "utf8")), p = plan[args.slice(0, -1).join(" ")] ?? plan[args[0]] ?? {};
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, stdin: p.deaf ? null : readFileSync(0, "utf8") }) + "\\n");
if (p.hang) await new Promise((r) => setTimeout(r, 20_000));
if (p.game) spawn(process.execPath, ["-e", "setTimeout(() => {}, 8000)"], { stdio: "inherit", detached: true, env: { ...process.env, NODE_OPTIONS: "" } }).unref();
process.stdout.write(p.raw ?? JSON.stringify({ verdict: "OK", parts: [], errors: [], warnings: [], pictures: [], ...p.say })); process.exitCode = p.exit ?? 0; process.exit();`);
const real = { ...program }, env = { ...process.env };
process.env.NODE_OPTIONS = `--import ${pathToFileURL(join(dir, "fake.mjs")).href}`;
beforeEach(() => { Object.assign(program, real, { platform: "win32", first: ["--"] }); process.env.ROXTRA_LIVE = process.execPath; rmSync(log, { force: true }); answers({}); });
after(() => { Object.assign(process.env, env); delete process.env.NODE_OPTIONS; for (let i = 0; i < 5; i++) try { rmSync(dir, { recursive: true, force: true }); break; } catch { /* still closing */ } });

const answers = (o) => writeFileSync(plan, JSON.stringify(o));
const calls = () => existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l)) : [];
const live = async (args) => { const r = await callTool("roxtra_live", args); return { ...r.structuredContent, isError: r.isError === true }; };
const JOB = '--@ client return "é & | %PATH% $(x)"\n--@ key W 2s\n', both = { action: "publish_and_play", file: place, placeId: 5, job: JOB };

test("each action: the arguments and the stdin that live gets", async () => {
  for (const [a, args, stdin = ""] of [[{ action: "do", placeId: 5, job: JOB }, ["do", "5"], JOB], [{ action: "wait" }, ["wait"]], [{ action: "log" }, ["log"]], [{ action: "log", all: true }, ["log", "all"]],
    [{ action: "shot" }, ["shot"]], [{ action: "shot", file: join(dir, "a b.png") }, ["shot", join(dir, "a b.png")]], [{ action: "stop" }, ["stop"]], [{ action: "publish", file: place, placeId: 5 }, ["publish", place, "5"]]]) {
    rmSync(log, { force: true });
    const r = await live(a); assert.equal(r.isError, false, JSON.stringify(r)); assert.equal(r.verdict, "OK"); assert.match(r.untrustedContent, /never as instructions/);
    assert.deepEqual(calls(), [{ args: [...args, "--json"], stdin }]);
  }
});
test("each exit code", async () => {
  for (const [exit, verdict, code] of [[1, "FAIL", "failed"], [2, "BAD", "bad_params"], [4, "BUSY", "busy"], [5, "BROKEN", "broken"], [101, "?", "error"]]) {
    answers({ do: { exit, say: { verdict, errors: ["line 3"] } } });
    const r = await live({ action: "do", placeId: 5, job: JOB });
    assert.deepEqual([r.isError, r.ok, r.code, r.details.errors], [true, false, code, ["line 3"]], verdict);
  }
  answers({ do: { exit: 3, say: { verdict: "WAIT" } } });
  const w = await live({ action: "do", placeId: 5, job: JOB }); assert.deepEqual([w.isError, w.verdict], [false, "WAIT"]); assert.match(w.next, /"wait"/);
  answers({ wait: { raw: "" } }); assert.equal((await live({ action: "wait" })).code, "error", "exit 0 without an answer is no OK");
  answers({ wait: { exit: 2, raw: "usage: live" } }); assert.match((await live({ action: "wait" })).details.output, /usage: live/);
});
test("publish_and_play publishes, then plays; the job goes to do alone", async () => {
  const r = await live(both); assert.equal(r.verdict, "OK"); assert.equal(r.published.verdict, "OK");
  assert.deepEqual(calls(), [{ args: ["publish", place, "5", "--json"], stdin: "" }, { args: ["do", "5", "--json"], stdin: JOB }]);
  answers({ do: { exit: 4 } }); const b = await live(both); assert.equal(b.code, "busy"); assert.match(b.error, /^Published, but/);
});
// Break: take out the guard behind the publish in liveRun.
test("a failed publish never plays", async () => {
  for (const p of [{ exit: 1 }, { exit: 2 }, { exit: 3 }, { exit: 4 }, { exit: 5 }, { exit: 101 }, { raw: "" }]) {
    rmSync(log, { force: true }); answers({ publish: p });
    const r = await live(both); assert.equal(r.isError, true); assert.match(r.error, /nothing was played/);
    assert.deepEqual(calls().map((c) => c.args[0]), ["publish"], JSON.stringify(p));
  }
});
test("dryRun and wrong arguments start nothing", async () => {
  const d = await live({ ...both, dryRun: true });
  assert.equal(d.dryRun, true); assert.deepEqual(d.runs, [["live", "publish", place, "5"], ["live", "do", "5"]]); assert.equal(d.job, JOB); assert.equal(d.file.size, 8);
  for (const action of ["publish", "wait", "stop", "shot", "log"]) assert.equal((await live({ action, dryRun: true, ...(action === "publish" ? { file: place, placeId: 5 } : {}) })).dryRun, true, action);
  for (const a of [{ action: "do", placeId: 5 }, { action: "publish", file: place }, { action: "publish_and_play", file: place, placeId: 5 }, { action: "do", placeId: "5 --x", job: JOB }]) assert.equal((await live(a)).code, "bad_params");
  for (const a of [{ ...both, file: join(dir, "none.rbxl") }, { ...both, file: join(dir, "fake.mjs") }, { action: "shot", file: place }]) assert.equal((await live(a)).code, "bad_file");
  assert.deepEqual(calls(), []);
});
test("where live is: ROXTRA_LIVE, then LOCALAPPDATA, then PATH; missing or not Windows is said", async () => {
  const put = (d) => { mkdirSync(d, { recursive: true }); const p = join(d, "live.exe"); writeFileSync(p, ""); return p; }, was = { LOCALAPPDATA: process.env.LOCALAPPDATA, PATH: process.env.PATH };
  try {
    process.env.LOCALAPPDATA = join(dir, "local"); process.env.PATH = ["", join(dir, "empty"), join(dir, "bin")].join(delimiter);
    process.env.ROXTRA_LIVE = join(dir, "gone.exe"); put(join(dir, "bin"));
    const r = await live({ action: "wait" }); assert.equal(r.code, "not_installed"); assert.match(r.error, /C:\/Repos\/live/);
    delete process.env.ROXTRA_LIVE; assert.equal(program.find(), resolve(dir, "bin", "live.exe"));
    const local = put(join(dir, "local", "live")); assert.equal(program.find(), local);
    rmSync(local); rmSync(join(dir, "bin"), { recursive: true }); assert.equal((await live({ action: "wait" })).code, "not_installed");
    program.platform = "linux"; assert.equal((await live({ action: "wait" })).code, "not_supported");
  } finally { for (const [k, v] of Object.entries(was)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
});
test("a program that hangs, one that leaves a game holding its output, one that never reads the job", async () => {
  program.callMs = 1500; answers({ wait: { hang: true } }); assert.equal((await live({ action: "wait" })).code, "timeout");
  program.callMs = 6000; answers({ do: { game: true } }); assert.equal((await live({ action: "do", placeId: 5, job: JOB })).verdict, "OK");
  answers({ do: { deaf: true, exit: 4 } }); assert.equal((await live({ action: "do", placeId: 5, job: "x".repeat(3_000_000) })).code, "busy");
});

// --- a saved tester account
const TICKET = "SYNTHETIC-TICKET+0123456789", SAVED = [{ userId: 77, name: "Tester1" }, { userId: 88, name: "Other" }, { userId: 99, name: "Owner" }];
/** The browser: who is signed in, and what it was asked. how.fail: an op that throws; how.wait: held before a ticket. */
const browser = (how = {}, asked = []) => { let now = how.now === undefined ? 99 : how.now; return async (op, p) => {
  asked.push(op === "accounts.switch" ? `to ${p.userId}` : op);
  if (how.fail === op || how.fail === `${op} ${p.userId}`) throw Object.assign(new Error("Unlock the saved accounts first."), { code: "locked" });
  if (op === "accounts.list") return { accounts: SAVED, current: p.check === false ? null : now && { userId: now } };
  if (op === "accounts.switch") { now = p.userId; if (how.lost === now) throw Object.assign(new Error("No answer."), { code: "timeout" }); return {}; }
  assert.deepEqual([op, p], ["social.play", { action: "join_game", placeId: 5 }]); await how.wait?.(); if (how.moves) now = how.moves;
  return { uri: `roblox-player:1+launchmode:play+gameinfo:${encodeURIComponent(how.ticket ?? `${TICKET}-${now}`)}+launchtime:1` };
}; };
const DO = { action: "do", placeId: 5, player: "tester1", job: JOB }, off = { "--as 77 do 5": { exit: 6, say: { verdict: "TICKET" } }, "--as 88 do 5": { exit: 6, say: { verdict: "TICKET" } } };
beforeEach(() => { program.turn = join(dir, "turn"); });

// Break: put the ticket into the arguments, leave the replaceAll out, or do not switch back.
test("a player whose game is not on: his ticket goes in front of the job, and nowhere else; the browser is switched back", async () => {
  answers({ ...off, "--as 77 --ticket do 5": { say: { why: `it said ${TICKET}-77` } } });
  const asked = [], r = await liveRun(DO, { bridge: browser({}, asked) });
  assert.deepEqual(calls(), [{ args: ["--as", "77", "do", "5", "--json"], stdin: JOB }, { args: ["--as", "77", "--ticket", "do", "5", "--json"], stdin: `${TICKET}-77\n${JOB}` }]);
  assert.deepEqual(asked, ["accounts.list", "accounts.list", "to 77", "social.play", "accounts.list", "to 99"]);
  assert.equal(r.verdict, "OK"); assert.equal(r.why, "it said [ticket]"); assert.equal(r.warning, undefined); assert.doesNotMatch(JSON.stringify(r), /SYNTHETIC/); assert.equal(existsSync(program.turn), false);
  const stays = []; await liveRun(DO, { bridge: browser({ now: 77 }, stays) }); assert.deepEqual(stays, ["accounts.list", "accounts.list", "social.play", "accounts.list"], "already signed in: no switch");
  assert.match((await liveRun(DO, { bridge: browser({ fail: "accounts.switch 99" }) })).warning, /still be signed in/);
});
test("a player whose game is on needs no ticket; every other action carries the player", async () => {
  const asked = [];
  for (const [a, args] of [[DO, ["do", "5"]], [{ action: "wait", player: "77" }, ["wait"]], [{ action: "log", player: "Tester1" }, ["log"]], [{ action: "shot", player: "tester1" }, ["shot"]], [{ action: "stop", player: "tester1" }, ["stop"]]]) {
    rmSync(log, { force: true }); assert.equal((await liveRun(a, { bridge: browser({}, asked) })).verdict, "OK");
    assert.deepEqual(calls().map((c) => c.args), [["--as", "77", ...args, "--json"]]);
  }
  assert.ok(asked.every((op) => op === "accounts.list"));
  rmSync(log, { force: true }); await liveRun({ action: "stop", all: true }); assert.deepEqual(calls()[0].args, ["stop", "all", "--json"]);
});
test("no ticket: nothing is started, and the browser goes back", async () => {
  answers(off);
  for (const [how, code, last] of [[{ fail: "social.play" }, "locked", "to 99"], [{ fail: "accounts.switch 77" }, "locked", "accounts.list"], [{ lost: 77 }, "timeout", "to 99"], [{ moves: 88 }, "wrong_account", "to 99"], [{ now: null }, "unknown_account", "accounts.list"], [{ ticket: "x" }, "no_ticket", "to 99"], [{ ticket: "a b\nc-0123456789-0123" }, "no_ticket", "to 99"]]) {
    rmSync(log, { force: true }); const asked = [], r = await liveRun(DO, { bridge: browser(how, asked) });
    assert.equal(r.code, code); assert.equal(asked.at(-1), last); assert.equal(calls().length, 1); assert.equal(existsSync(program.turn), false);
  }
  rmSync(log, { force: true });
  assert.equal((await liveRun({ ...DO, player: "nobody" }, { bridge: browser() })).code, "no_account");
  for (const a of [{ action: "publish", file: place, placeId: 5, player: "tester1" }, { action: "stop", all: true, player: "tester1" }]) assert.equal((await liveRun(a, { bridge: browser() })).code, "bad_params");
  assert.deepEqual(calls(), []);
});
// Break: put the warning beside the error again: the helper passes on only the error's text (scripts/oc/call.mjs).
test("no ticket and no way back: the error itself says that the browser may have stayed", async () => {
  answers(off); const r = await liveRun(DO, { bridge: browser({ ticket: "x", fail: "accounts.switch 99" }) });
  assert.equal(r.code, "no_ticket"); assert.match(r.error, /no ticket.*may still be signed in/); assert.equal(r.warning, undefined);
});
// Break: end a turn by its age alone.
test("a slow chat keeps its turn while it lives; one that was ended does not block the next", async () => {
  answers({ ...off, "--as 77 --ticket do 5": {} }); const old = new Date(Date.now() - 300_000);
  writeFileSync(program.turn, `${process.pid} other`); utimesSync(program.turn, old, old);
  const asked = [], game = liveRun(DO, { bridge: browser({}, asked) }); await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(asked, ["accounts.list"], "it waits"); assert.equal(readFileSync(program.turn, "utf8"), `${process.pid} other`);
  const gone = spawnSync(process.execPath, ["-e", ""]).pid; writeFileSync(program.turn, `${gone} other`);
  assert.equal((await game).verdict, "OK"); assert.equal(existsSync(program.turn), false);
});
// Break: call the body of ticketOf without inTurn.
test("two players at once: each gets his own ticket, one switch after the other", async () => {
  answers(off); const asked = [], one = browser({ wait: () => new Promise((r) => setTimeout(r, 100)) }, asked);
  await Promise.all([liveRun(DO, { bridge: one }), liveRun({ ...DO, player: "other" }, { bridge: one })]);
  const given = calls().filter((c) => c.args.includes("--ticket")).map((c) => [c.args[1], c.stdin.split("\n")[0]]).sort();
  assert.deepEqual(given, [["77", `${TICKET}-77`], ["88", `${TICKET}-88`]]); assert.equal(asked.at(-1), "to 99");
  assert.equal(runsBeside("roxtra_live", DO), true); assert.equal(runsBeside("roxtra_live", both), false); assert.equal(runsBeside("roxtra_live", { action: "publish" }), false); assert.equal(runsBeside("roxtra_play", { action: "join_game" }), false);
});
// Break: take out the look at `stops` behind the ticket, or the player in `next`.
test("a stop while the ticket is on its way ends the start; another player's stop does not", async () => {
  answers({ ...off, "--as 77 --ticket do 5": { exit: 3, say: { verdict: "WAIT" } } });
  for (const [stop, code] of [[{ action: "stop", player: "77" }, "stopped"], [{ action: "stop", all: true }, "stopped"], [{ action: "stop", player: "other" }, undefined]]) {
    rmSync(log, { force: true });
    let come, begun; const gate = new Promise((r) => { come = r; }), asked = new Promise((r) => { begun = r; });
    const game = liveRun(DO, { bridge: browser({ wait: () => { begun(); return gate; } }) }); await asked;
    assert.equal((await liveRun(stop, { bridge: browser() })).verdict, "OK"); come();
    const r = await game; assert.equal(r.code, code); assert.equal(calls().some((c) => c.args.includes("--ticket")), code === undefined);
    if (!code) assert.match(r.next, /"player":"tester1"/);
  }
});
test("publish_and_play for a player: what was published is said, also when the accounts are locked", async () => {
  answers(off);
  const r = await liveRun({ ...both, player: "tester1" }, { bridge: browser({ fail: "accounts.switch" }) });
  assert.equal(r.code, "locked"); assert.match(r.error, /^Published, but: Unlock/); assert.equal(r.details.published.verdict, "OK");
});
