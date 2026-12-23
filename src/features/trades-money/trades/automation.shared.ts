// The rules, their log and which trades were judged, as saved for this account. One key holds all three, so each change is made on what is
// saved now: a second tab keeps its rules, and a failed read never leads to a save.
import { change, onSaved, saved } from "../saved";
import type { View } from "./store.shared";
import { addAudit, auditFor, markEvaluated, mergeRules, normalizeRules, parseAutomation, skippedAudit, wouldOutcome, type AuditEntry, type Automation, type Decision, type Rules } from "./rules";

// Loaded once with it: every part of the panel that judges or logs uses these.
export { evaluateTrade, hasAnyRule, isOpenTrade, normalizeRules, type AuditEntry, type Decision, type Direction, type Rules } from "./rules";

const KEY = "roxtra.tradeRules";
/** null: not read yet. `error`: it can't be read, so nothing may be saved over it. */
export const automation: { now: Automation | null; error: string } = { now: null, error: "" };
let uid: number | null = null;
const heard = new Set<() => void>();
const set = (a: Automation) => { automation.now = a; automation.error = ""; for (const run of [...heard]) run(); };

export async function loadAutomation(view: View, me: number | null, run: () => void): Promise<void> {
  const undo = (stop: () => void) => view.signal.addEventListener("abort", stop, { once: true });
  heard.add(run); undo(() => heard.delete(run));
  uid = me; automation.now = null; automation.error = ""; // rules of an earlier visit may have changed: none until these are read
  try { if (!me) throw new Error("Nobody is logged in"); const now = parseAutomation(await saved(me, KEY, "tr")); if (view.signal.aborted) return; set(now); onSaved({ undo }, me, KEY, (raw) => { set(parseAutomation(raw)); }); } catch { if (view.signal.aborted) return; automation.error = "Your trade rules couldn't be read. Nothing is judged and nothing is saved."; run(); }
}
const edit = (f: (a: Automation) => Automation | null) => { const me = uid; return change<Automation>(me, KEY, parseAutomation, f, "tr").then((a) => { if (me === uid) set(a); return a; }); };

/** Saves what differs between the form and what it showed (`was`). Every trade is judged again. */
export const saveRules = (form: unknown, was: unknown): Promise<unknown> => edit((a) => ({ ...a, rules: mergeRules(a.rules, normalizeRules(was), normalizeRules(form)), evaluated: [] }));
export const addLog = (list: readonly AuditEntry[]): Promise<unknown> => edit((a) => ({ ...a, audit: addAudit(a.audit, list) }));
export const clearLog = (): Promise<unknown> => edit((a) => ({ ...a, audit: [], evaluated: [] }));
/** What a dry run would have done, once per trade. Only for the rules they were judged by: another tab may have saved new ones. */
export async function logJudged(list: readonly Decision[], rules: Rules): Promise<void> {
  const seen = new Set(automation.now?.evaluated), fresh = list.filter((d) => !d.waiting && !seen.has(d.tradeId));
  if (!fresh.length) return;
  await edit((a) => {
    if (JSON.stringify(a.rules) !== JSON.stringify(rules)) return null;
    const add: AuditEntry[] = [];
    let evaluated = a.evaluated;
    for (const d of fresh) {
      if (evaluated.includes(d.tradeId)) continue;
      if (d.decline) add.push(auditFor(d, "dry-run", wouldOutcome(d.direction))); else if (d.skippedProjected) add.push(skippedAudit(d));
      evaluated = markEvaluated(evaluated, d.tradeId);
    }
    return evaluated === a.evaluated ? null : { ...a, evaluated, audit: addAudit(a.audit, add) };
  });
}
