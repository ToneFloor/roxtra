// The gate's page side asks the worker, which keeps the record. Everything that arrives is checked again here.
import { message } from "../../../core/messages";
import type { End, Job, PageKind, Reserved, Spend } from "./types";

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec | null => (v && typeof v === "object" && !Array.isArray(v) ? v as Rec : null);
const uid = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const key = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const KINDS: readonly PageKind[] = ["buy", "buy_resale", "ps_renew", "ps_create", "transfer"];
const IDS = new Set(["name", "item", "product", "instance", "place", "universe", "server", "transfer"]);

type Thing = Omit<Spend, "since">;
/** null: refuse. Only these kinds: a page can't touch the records of MCP's payouts and uploads. */
function readThing(v: unknown): Thing | null {
  const s = rec(v), kind = s?.["kind"], target = s?.["target"], quote = s?.["quote"], ids = s?.["ids"] === undefined ? {} : rec(s["ids"]);
  if (!s || !uid(s["uid"]) || !KINDS.includes(kind as PageKind) || typeof target !== "string" || !target || target.length > 200 || !ids) return null;
  if (quote !== undefined && !(typeof quote === "number" && Number.isSafeInteger(quote) && quote >= 0)) return null;
  const list = Object.entries(ids).filter(([k, x]) => IDS.has(k) && (typeof x === "number" ? Number.isFinite(x) : typeof x === "string" && x.length <= 300));
  return { uid: s["uid"], kind: kind as string, target, ...(quote === undefined ? {} : { quote }), ids: Object.fromEntries(list) };
}
/** A payment also says when its price was read. */
export function readSpend(v: unknown): Spend | null {
  const s = readThing(v), since = rec(v)?.["since"];
  return s && typeof since === "number" && Number.isFinite(since) ? { ...s, since } : null;
}

const limit = [20, 500] as const, from = "roblox" as const;
export const reserve = /* @__PURE__ */ message<{ spend: Spend; id: string; again?: string }, Reserved>("rx-pay-reserve", { from, limit, input: (v) => {
  const r = rec(v), spend = readSpend(r?.["spend"]), id = r?.["id"], again = r?.["again"];
  return spend && key(id) && (again === undefined || (typeof again === "string" && again.length <= 80)) ? { spend, id, ...(again === undefined ? {} : { again }) } : null;
} });
export const settle = /* @__PURE__ */ message<{ uid: number; id: string; end: End; attempt?: string }, void>("rx-pay-settle", { from, limit, input: (v) => {
  const r = rec(v), id = r?.["id"], end = r?.["end"], attempt = r?.["attempt"];
  return r && uid(r["uid"]) && typeof id === "string" && id.length <= 80 && (end === "done" || end === "failed" || end === "unknown") && (attempt === undefined || key(attempt)) ? { uid: r["uid"], id, end, ...(attempt === undefined ? {} : { attempt }) } : null;
} });
export const open = /* @__PURE__ */ message<Thing, Job | null>("rx-pay-open", { from, limit: [40, 250], input: readThing });
export const paid = /* @__PURE__ */ message<Thing, boolean>("rx-pay-paid", { from, limit: [40, 250], input: readThing });
export const lease = /* @__PURE__ */ message<{ uid: number; id: string; on: boolean }, boolean>("rx-pay-lease", { from, limit, input: (v) => {
  const r = rec(v), id = r?.["id"];
  return r && uid(r["uid"]) && key(id) && typeof r["on"] === "boolean" ? { uid: r["uid"], id, on: r["on"] } : null;
} });
