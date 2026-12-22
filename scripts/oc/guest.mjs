// A guest's side of the helper: `mcp.mjs --guest <name>`, started by the server's SSH with a fixed command line (guests.mjs writes it). Who the guest
// is comes from that line alone, what they may do from guests.json, read again for every call. Every call goes to the browser's worker, which checks
// it all again: no tool ever runs in this process, so nothing here reads a file or a key for a guest.
// What they change and what they were refused goes into a file of its own first (record.mjs).
import { randomUUID } from "node:crypto";
import { LIVE, TOOLS, isRead, label } from "../tools/all.mjs";
import { checkArgs } from "../tools/args.mjs";
import { GUEST, NEVER_ARGS, neededFor, whyNot } from "../tools/guest.mjs";
import { help } from "../tools/help.mjs";
import { callBridge } from "./bridge.mjs";
import { asObject, failed, no, out } from "./call.mjs";
import { readGuests } from "./guests-file.mjs";
import { begin, end, refusal } from "./record.mjs";
import { isObj } from "./state.mjs";

/** @param {string} name @returns {import("./guests-file.mjs").Guest | null} */
const find = (name) => { try { return readGuests().find((g) => g.name === name) ?? null; } catch { return null; } };

/** As in the worker's calls.ts: only community steps can run in a batch. @param {any} s */
const stepOp = (s) => { const op = typeof s.tool === "string" ? LIVE.get(s.tool)?.op : s.op; return typeof op === "string" && op.startsWith("group.") ? op : null; };
const OWN = TOOLS.filter((t) => t.name === "roxtra_status" || t.name === "roxtra_help");

/** The tools with only what this guest may use. @param {readonly string[]} allow */
export function toolsFor(allow) {
  const on = (/** @type {string} */ rule) => !rule || rule.split("+").every((k) => allow.includes(k));
  return [...OWN, ...[...LIVE.values()].flatMap((/** @type {any} */ d) => {
    const rule = Object.hasOwn(GUEST, d.op) ? GUEST[d.op] : undefined; if (rule === undefined) return [];
    const { action, ...rest } = d.schema.properties, props = Object.fromEntries(Object.entries(rest).filter(([k]) => !NEVER_ARGS.includes(k)));
    if (typeof rule === "string") return on(rule) ? [{ ...d.tool, inputSchema: { ...d.schema, properties: props } }] : [];
    const may = action.enum.filter((/** @type {string} */ a) => { const need = neededFor(d.op, { action: a }); return need !== null && on(need); });
    return may.length ? [{ ...d.tool, description: `Only these actions are open to you: ${may.join(", ")}. ${d.tool.description}`, inputSchema: { ...d.schema, properties: { action: { ...action, enum: may }, ...props } } }] : [];
  })];
}

const GONE = "The owner has ended this access.";
/** @param {string} name from the command line @returns {import("./server.mjs").Desk} */
export function guestDesk(name) {
  return {
    instructions: "ROXTRA. You use one Roblox account that its owner shares from their own server. Some tools and actions are closed to you, and spending Robux has a daily limit set by the owner. roxtra_status shows what is open. Most write tools accept dryRun:true to preview.",
    tools: () => { const g = find(name); return g ? toolsFor(g.allow) : []; },
    async call(tool, given) {
      const g = find(name); if (!g) return no(GONE, "forbidden");
      const args = given ?? {}; if (!isObj(args)) return no("arguments must be an object");
      if (tool === "roxtra_help" || tool === "roxtra_status") {
        if (Object.keys(args).length) return no("this tool takes no arguments");
        const r = await callBridge("guest", { guest: g, op: "guest.status", params: {} }, 30_000);
        if (tool === "roxtra_status") return r.ok === true ? out(asObject(r.data)) : failed(r);
        return out(help(r.ok === true, /** @type {any} */ (toolsFor(g.allow)), ["You are a guest: the owner shares this one account with you. roxtra_status shows what is open to you, the Robux left today and your last calls."]));
      }
      const def = /** @type {any} */ (LIVE.get(tool)), why = def ? whyNot(g.allow, def.op, args, stepOp) : "A guest can never do this."; // the shared role report too
      if (why) { refusal(name, tool, args, why); return no(why, "forbidden"); }
      const problem = checkArgs(def, args); if (problem) { refusal(name, tool, args, "The arguments were wrong."); return no(problem); }
      const id = randomUUID(), read = isRead(tool, args);
      if (!read) try { begin(name, id, tool, args); } catch { return no("Nothing was done: the owner's record of your calls can't be written. When it filled up, it takes new calls again 7 days later. Ask the owner.", "record_full"); }
      const r = await callBridge("guest", { guest: g, op: def.op, params: args }), { data } = r;
      if (read && r.code === "unknown_outcome") try { begin(name, id, tool, args); } catch { /* it changed nothing itself */ }
      if (!read || r.code === "unknown_outcome") end(name, id, tool, r.ok !== true ? typeof r.code === "string" ? r.code : "error" : def.op === "batch" && data?.summary?.failed > 0 ? `ok, but ${data.summary.failed} steps failed` : "ok");
      if (r.ok !== true) return failed(r, "bridge error");
      return out(label(tool, asObject(data)), def.op === "batch" && data?.summary?.failed > 0);
    },
  };
}
