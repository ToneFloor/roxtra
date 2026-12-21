// The activity list: the last 100 calls, in memory and written at most every 500 ms.
import { MCP_LOG_KEY as KEY, type McpLogEntry } from "../messages";
import { unref } from "./value";

/** Loaded once, so calls that arrive together all land in the same list. null: what is stored cannot be read, so it is left alone. */
let list: Promise<McpLogEntry[] | null> | undefined, timer: ReturnType<typeof setTimeout> | null = null;
const load = () => list ??= chrome.storage.local.get(KEY).then((r) => { const v: unknown = r?.[KEY]; return v === undefined ? [] : Array.isArray(v) ? v.slice(-100) as McpLogEntry[] : null; }, () => null);
export async function record(e: McpLogEntry): Promise<void> {
  const log = await load();
  if (!log) return;
  log.push(e);
  if (log.length > 100) log.splice(0, log.length - 100);
  timer ??= unref(setTimeout(() => { timer = null; void save(); }, 500));
}
const save = async () => { const log = await list; if (log) await chrome.storage.local.set({ [KEY]: log }).catch(() => undefined); };
/** The user pressed Clear: that also replaces a list that could not be read. */
export async function clearLog(): Promise<void> {
  list = Promise.resolve([]);
  await save();
}
