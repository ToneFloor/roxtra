// The activity list: the owner's last 100 calls and the last 100 of everybody they share the account with, in memory and written at most every 500 ms.
// What a guest did stands in a file on their server, too (scripts/oc/record.mjs): that one can't be pushed out.
import { MCP_LOG_KEY as KEY, type McpLogEntry } from "../messages";
import { unref } from "./value";

/** Loaded once, so calls that arrive together all land in the same list. null: what is stored cannot be read, so it is left alone. */
let list: Promise<McpLogEntry[] | null> | undefined, timer: ReturnType<typeof setTimeout> | null = null;
const load = () => list ??= chrome.storage.local.get(KEY).then((r) => { const v: unknown = r?.[KEY]; return v === undefined ? [] : Array.isArray(v) ? v.slice(-200) as McpLogEntry[] : null; }, () => null);
export async function record(e: McpLogEntry): Promise<void> {
  const log = await load();
  if (!log) return;
  log.push(e);
  const same = log.filter((x) => !x.guest === !e.guest);
  for (const old of same.slice(0, -100)) log.splice(log.indexOf(old), 1); // a guest never pushes out a line of the owner
  timer ??= unref(setTimeout(() => { timer = null; void save(); }, 500));
}
/** One guest's own calls, newest first, and never anybody else's. */
export const linesOf = async (guest: string): Promise<McpLogEntry[]> => (await load() ?? []).filter((e) => e.guest === guest).slice(-20).reverse();
const save = async () => { const log = await list; if (log) await chrome.storage.local.set({ [KEY]: log }).catch(() => undefined); };
/** The user pressed Clear: that also replaces a list that could not be read. */
export async function clearLog(): Promise<void> {
  list = Promise.resolve([]);
  await save();
}
