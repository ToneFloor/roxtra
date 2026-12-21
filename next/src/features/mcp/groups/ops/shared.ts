// What the ops tools share: reads that Roblox takes as a POST, several reads in one answer, and hiding secrets.
import type { Fetch } from "../../worker/roblox";
import { clampLimit, isFail, isObj, type Obj } from "../../worker/value";
import { type Action, type Req, sent, wrong } from "../kit";

export const AP = "https://apis.roblox.com";
/** Changes nothing, so a dry run sends it too, whatever its method. */
export const look = (make: (p: Obj) => Req): Action => (p, f) => sent(make(p), p, f);
/** {name: answer}, or the first refusal. */
export const looks = (make: (p: Obj) => Record<string, Req>): Action => async (p, f) => { const out: Obj = {}; for (const [k, r] of Object.entries(make(p))) out[k] = await sent(r, p, f); return out; };
export const limit = (p: Obj): number | undefined => p.limit === undefined ? undefined : clampLimit(p.limit, 25);
export const body = (p: Obj): Obj => isObj(p.body) ? p.body : wrong("body must be an object.");

type Hide = (key: string, v: unknown) => unknown;
/** Replaces what `hide` names, at any depth. undefined: leave it. */
export function hidden(d: unknown, hide: Hide): unknown {
  if (Array.isArray(d)) return d.map((x) => hidden(x, hide));
  return isObj(d) ? Object.fromEntries(Object.entries(d).map(([k, v]) => { const h = hide(k, v); return [k, h === undefined ? hidden(v, hide) : h]; })) : d;
}
/** All of a tool's answers go through `hide`: a dry run and an error can repeat what was sent. */
export const hiding = (hide: Hide, tools: Readonly<Record<string, Action>>): Record<string, Action> => Object.fromEntries(Object.entries(tools).map(([name, run]) => [name, async (p: Obj, f: Fetch, a: string) => {
  try { return hidden(await run(p, f, a), hide); } catch (e) { throw isFail(e) ? hidden(e, hide) : e; }
}]));
