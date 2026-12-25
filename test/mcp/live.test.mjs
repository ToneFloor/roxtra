// roxtra_live (scripts/tools/live.mjs) against a fake `live`: node itself, with a preload that notes its arguments and stdin and answers as told.
// No Roblox, no network, no browser. The real program starts on Windows only, so the platform is set here.
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { callTool } from "../../scripts/oc/call.mjs";
import { program } from "../../scripts/tools/live.mjs";

const dir = mkdtempSync(join(tmpdir(), "rx-live-")), log = join(dir, "calls.log"), plan = join(dir, "plan.json"), place = join(dir, "my place & co.rbxl");
writeFileSync(place, "<roblox!");
writeFileSync(join(dir, "fake.mjs"), `import { appendFileSync, readFileSync } from "node:fs"; import { basename } from "node:path"; import { spawn } from "node:child_process";
const args = [basename(process.argv[1]), ...process.argv.slice(2)], { [args[0]]: p = {} } = JSON.parse(readFileSync(${JSON.stringify(plan)}, "utf8"));
appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args, stdin: p.deaf ? null : readFileSync(0, "utf8") }) + "\\n");
if (p.hang) await new Promise((r) => setTimeout(r, 20_000));
if (p.game) spawn(process.execPath, ["-e", "setTimeout(() => {}, 8000)"], { stdio: "inherit", detached: true, env: { ...process.env, NODE_OPTIONS: "" } }).unref();
process.stdout.write(p.raw ?? JSON.stringify({ verdict: "OK", parts: [], errors: [], warnings: [], pictures: [], ...p.say })); process.exitCode = p.exit ?? 0; process.exit();`);
const real = { ...program }, env = { ...process.env };
process.env.NODE_OPTIONS = `--import ${pathToFileURL(join(dir, "fake.mjs")).href}`;
beforeEach(() => { Object.assign(program, real, { platform: "win32" }); process.env.ROXTRA_LIVE = process.execPath; rmSync(log, { force: true }); answers({}); });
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
