// Changing stored data without two tabs erasing each other. Extension pages and the worker share one lock. A page script can't use it (locks on
// roblox.com are open to Roblox's scripts too), so it sends "write this if nothing changed since I read it" and tries again when something did.
import { readKeys, type Items } from "./settings/keys";
import { message, send } from "./messages";

/** The worker and our own pages write themselves; a script on roblox.com asks the worker. */
export const direct = (): boolean => typeof document === "undefined" || location.protocol.endsWith("-extension:");
/** Keys a script on roblox.com may change through the worker. Never the vault, the settings (their own message) or MCP's records. */
export const siteKey = (k: string): boolean => /^(roxtra|rx)\.[\w.-]+(@\d{1,15})?$/.test(k) && !/^(rx\.accounts|roxtra\.settings)/.test(k);

const isItems = (v: unknown): v is Items => !!v && typeof v === "object" && !Array.isArray(v);
/** Page script to worker: "write `next` if these keys still hold what I read". */
export const swap = /* @__PURE__ */ message<{ keys: string[]; seen: string; next: Items }, boolean>("swap", {
  from: "roblox",
  input: (v) => isItems(v) && Array.isArray(v["keys"]) && v["keys"].length > 0 && v["keys"].length <= 64 && v["keys"].every((k) => typeof k === "string" && siteKey(k)) && typeof v["seen"] === "string"
    && isItems(v["next"]) && Object.keys(v["next"]).every((k) => (v["keys"] as string[]).includes(k)) ? v as never : null,
});

const digest = async (v: Items): Promise<string> => {
  const text = JSON.stringify(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, "0")).join("");
};
/** Set, and remove what is null. */
async function put(next: Items): Promise<void> {
  const gone = Object.keys(next).filter((k) => next[k] === null), set = Object.fromEntries(Object.entries(next).filter(([, v]) => v !== null && v !== undefined));
  if (Object.keys(set).length) await chrome.storage.local.set(set);
  if (gone.length) await chrome.storage.local.remove(gone);
}

// The worker decides alarms and menus from some keys. It does not listen to storage: that would wake it for every write of any tab.
export const changed = /* @__PURE__ */ message<string[], void>("rx-changed", { from: "extension", input: (v) => Array.isArray(v) && v.length < 200 && v.every((k) => typeof k === "string") ? v : null });
/** The worker puts its own listener here. */
export const notice: { run: ((keys: string[]) => void) | null } = { run: null };
export function tell(keys: string[]): void {
  if (notice.run) notice.run(keys); else if (typeof document !== "undefined") void send(changed, keys).catch(() => {});
}

let queue: Promise<unknown> = Promise.resolve();
/** One at a time across the worker and every extension page. A page script must not use it: its locks belong to roblox.com. */
export function locked<T>(run: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks;
  if (locks) return locks.request("roxtra.settings", run) as Promise<T>;
  const p = queue.then(run, run); // Node in unit tests
  queue = p.catch(() => {});
  return p;
}

/** The worker's side of `swap`. */
export async function swapIn({ keys, seen, next }: { keys: string[]; seen: string; next: Items }): Promise<boolean> {
  const done = await locked(async () => {
    if (await digest(await readKeys(keys)) !== seen) return false;
    await put(next);
    return true;
  });
  if (done) tell(Object.keys(next));
  return done;
}

/** Read, change and write as one step: two tabs can never erase each other's change. `change` gets the stored values and returns the keys to
 *  write (null removes one), or null to leave everything. It may run again when someone else was faster, so it must only compute.
 *  Rejects, and writes nothing, when the read or the write fails. Gives back what was written. */
export async function update(keys: readonly string[], change: (have: Items) => Items | null): Promise<Items | null> {
  if (direct()) {
    const next = await locked(async () => { const n = change(await readKeys(keys)); if (n) await put(n); return n; });
    if (next) tell(Object.keys(next));
    return next;
  }
  const no = keys.find((k) => !siteKey(k));
  if (no) throw new Error(`A page script can't change ${no}`);
  for (let i = 0; i < 20; i++) {
    const have = await readKeys(keys), seen = await digest(have), next = change(have);
    if (!next) return null;
    if (await send(swap, { keys: [...keys], seen, next })) return next;
  }
  throw new Error("Could not save: another tab keeps changing the same data");
}
