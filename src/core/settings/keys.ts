// The one storage listener of a page, and reads of stored keys.

export type Items = Record<string, unknown>;
type Watcher = { keys: readonly string[]; run: (now: Items) => void };
const watchers = new Set<Watcher>();
let listening = false;

/** `run` with the new values when one of these exact keys changed, in any tab. Pages only: in the worker it would wake it for every write. */
export function watchKeys(keys: readonly string[], run: (now: Items) => void): () => void {
  if (!listening) {
    listening = true;
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      for (const w of [...watchers]) {
        const hit = w.keys.filter((k) => k in changes);
        if (hit.length) w.run(Object.fromEntries(hit.map((k) => [k, changes[k]!.newValue])));
      }
    });
  }
  const w = { keys, run };
  watchers.add(w);
  return () => { watchers.delete(w); };
}

/** Values by key; a missing key is absent. A busy browser can refuse a read, so it is asked twice. Rejects when storage can't be read: that is not the same as empty. */
export const readKeys = (keys: readonly string[]): Promise<Items> => { const get = () => chrome.storage.local.get([...keys]); return get().catch(() => new Promise((r) => setTimeout(r, 900)).then(get)); };
