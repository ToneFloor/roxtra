// One op to the code that does it. No queue, cache or log here: call.ts wraps this.
import { accountsForMcp } from "./accounts";
import { callProblem, dryRunValid, GROUP_READS, PREVIEWED, stepOp, toolName } from "./calls";
import { loadGroup, loadPreview } from "./parts";
import type { Fetch } from "./roblox";
import { fail, type Failure, isObj, type Obj, ok, type Result } from "./value";

const badParams = (error: string): Failure => fail("bad_params", error);
const NOT_OBJECT = badParams("params must be object.");
export const errorText = (e: unknown): string => isObj(e) && typeof e.message === "string" && e.message || (e instanceof Error && e.message) || "Operation failed.";
const text = (v: unknown) => typeof v === "string" && v ? v : undefined;
const flag = (v: unknown) => typeof v === "boolean" ? v : undefined;
const given = <T extends Obj>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** The account switcher's six ops. They wait in its own queue. null: no such op. */
async function accountOp(op: string, p: Obj): Promise<Result | null> {
  switch (op) {
    case "accounts.list": return ok(await accountsForMcp().list(given({ check: flag(p.check) })));
    case "accounts.unlock": return text(p.passphrase) ? ok(await accountsForMcp().unlock(p.passphrase as string)) : { ok: false, error: "passphrase is required." };
    case "accounts.switch": {
      const problem = callProblem(op, p); if (problem) return badParams(problem);
      const pick = given({ id: text(p.id), userId: Number.isSafeInteger(p.userId) ? p.userId as number : undefined, name: text(p.name) });
      return Object.keys(pick).length ? ok(await accountsForMcp().switchTo(given({ ...pick, force: flag(p.force), reloadTabs: flag(p.reloadTabs) }))) : { ok: false, error: "Provide id, userId or name." };
    }
    case "accounts.saveCurrent": return ok(await accountsForMcp().saveCurrent());
    case "accounts.export": return ok(await accountsForMcp().exportAll(given({ includeCookies: flag(p.includeCookies) })));
    case "accounts.recovery":
      return p.action === "status" || p.action === "restore" || p.action === "discard" ? ok(await accountsForMcp().recovery(p.action)) : { ok: false, error: "Provide action: status, restore or discard." };
    default: return null;
  }
}

export async function dispatch(op: string, params: unknown, f: Fetch): Promise<Result> {
  if (isObj(params) && params.dryRun === true && PREVIEWED.has(op)) {
    const { dryRun: _, ...rest } = params;
    if (!dryRunValid(op, rest)) return badParams("A dry run needs a valid target (and a non-GET method for roblox.fetch).");
    return ok({ dryRun: true, tool: toolName(op), ...await (await loadPreview())(op, rest, f, { resolveAccount: (sel) => accountsForMcp().resolve(sel) }) });
  }
  if (op.startsWith("accounts.")) {
    if (params !== undefined && !isObj(params)) return NOT_OBJECT;
    const r = await accountOp(op, params ?? {}); if (r) return r;
  }
  if (!isObj(params)) return NOT_OBJECT;
  if (op === "batch") return batch(params, f);
  let p = params;
  if (op === "users.groups" && p.savedAccounts === true) {
    if (p.userId || p.userIds) return NOT_OBJECT;
    p = { ...p, userIds: await accountsForMcp().savedUserIds() };
  }
  const run = await loadGroup(op);
  return run ? run(op, p, f) : fail("unknown_op", "Unknown MCP operation.");
}

/** { $ref: "steps.0.data.groupId" }: a value from an earlier step, for id arguments only. */
function deref(key: string, v: unknown, done: readonly Result[]): unknown {
  if (!isObj(v) || !Object.hasOwn(v, "$ref")) return v;
  if (Object.keys(v).length !== 1 || typeof v.$ref !== "string" || !/^steps\.\d+\.data(\.\w+)*$/.test(v.$ref)) throw new Error("Expected steps.0.data.field.");
  const [, index, ...path] = v.$ref.split(".");
  let at: unknown = done[Number(index)];
  for (const k of path) {
    if (!at || typeof at !== "object" || !Object.hasOwn(at, k)) throw new Error("Missing or failed reference: " + v.$ref);
    at = (at as Obj)[k];
  }
  if (key === "userIds" ? !Array.isArray(at) : !["userId", "groupId", "roleId"].includes(key) || !Number.isSafeInteger(at)) throw new Error("Expected an ID or userIds reference.");
  return at;
}
const MAX_BYTES = 1_900_000;
/** After one of these nothing more is sent, even with stopOnError:false: the next step would run blind or be refused too. */
const STOPS = ["challenge", "captcha", "two_step_failed", "timeout", "aborted", "unknown_outcome"];

/** Community steps under one login. No vault, no keys, no raw requests, no batch inside a batch. */
async function batch(p: Obj, f: Fetch): Promise<Result> {
  const width = p.concurrency ?? 1;
  if (!Array.isArray(p.steps) || !p.steps.length || p.steps.length > 50) return badParams("Give 1-50 steps.");
  if (typeof width !== "number" || !Number.isInteger(width) || width < 1 || width > 4) return badParams("Concurrency must be 1-4.");
  if (p.stopOnError !== undefined && typeof p.stopOnError !== "boolean") return badParams("stopOnError must be a boolean.");
  const plan: { op: string; params: Obj; free: boolean }[] = [];
  for (const s of p.steps as unknown[]) {
    if (!isObj(s) || !isObj(s.params) || ("op" in s) === ("tool" in s)) return badParams("Each step needs op or tool and params.");
    const op = stepOp(s); if (!op) return badParams("Only group tools can run in a batch.");
    plan.push({ op, params: s.params, free: GROUP_READS.includes(op) && !Object.values(s.params).some((v) => isObj(v) && "$ref" in v) });
  }
  const steps: Result[] = [];
  for (let i = 0, bytes = 0; i < plan.length;) {
    let end = i + 1; // neighbouring reads that need nothing from each other go together; everything else waits for what came before
    while (plan[i]!.free && end < plan.length && end - i < width && plan[end]!.free) end++;
    const wave = await Promise.all(plan.slice(i, end).map(async ({ op, params }): Promise<Result> => {
      try { return await dispatch(op, Object.fromEntries(Object.entries(params).map(([k, v]) => [k, deref(k, v, steps)])), f); } catch (e) { return badParams(errorText(e)); }
    }));
    for (const r of wave) {
      bytes += new TextEncoder().encode(JSON.stringify(r)).length;
      steps.push(bytes < MAX_BYTES ? r : badParams("Batch output too large. Use compact or fields. Check any writes before retrying."));
    }
    if (bytes >= MAX_BYTES || wave.some((r) => !r.ok && (p.stopOnError !== false || STOPS.includes(r.code ?? "")))) break;
    i = end;
  }
  const failed = steps.filter((r) => !r.ok).length;
  return ok({ steps, summary: { succeeded: steps.length - failed, failed, skipped: plan.length - steps.length } });
}
