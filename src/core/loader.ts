// Loads features and shared files. Each file is a factory, `export default $ => ({...})`, and never imports another one: the core fetches
// everything a feature needs side by side, then links it here. So shared code runs once per page, and files can hide behind a per-session address.
// What a page starts with comes in packs: one script with many factories, put on the page by the browser itself (build/packs.mjs). A pack only
// saves the asking. Whatever it did not bring, or a pack that never came, is fetched file by file.
type Exports = Record<string, unknown>;
export type Lookup = (file: string, name: string) => unknown;
type Factory = (use: Lookup) => Exports;
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export function createLoader(core: Exports, fetchFile: (file: string, again?: number) => Promise<{ default?: Factory }>) {
  const files = new Map<string, Promise<void>>(), packs = new Map<string, Promise<unknown>>(), soon = new Map<string, string>(), ready = new Map<string, Exports>([["core", core]]), made = new Map<string, Factory>();
  let tries = 0;
  const get = (file: string): Promise<void> => {
    let p = files.get(file);
    if (!p) {
      p = fetchFile(file).catch(() => wait(500).then(() => fetchFile(file, ++tries))).then((m) => { made.set(file, m.default!); });
      p.catch(() => files.delete(file)); // the next try may work
      files.set(file, p);
    }
    return p;
  };
  const link = (file: string): Exports => {
    let x = ready.get(file);
    if (!x) {
      const f = made.get(file);
      if (!f) throw new Error(`${file} is not loaded`);
      ready.set(file, x = f(use));
    }
    return x;
  };
  const use: Lookup = (file, name) => link(file)[name];
  /** Fetch a file. The result runs it (the first time) and gives what it exports. `needs`: every shared file it uses, also through others (the build knows them). */
  const bring = async (file: string, needs: readonly string[]): Promise<() => Exports> => {
    if (!ready.has(file)) {
      const p = made.has(file) ? null : soon.get(file);
      if (p) await unpack(p);
      const gone = [file, ...needs].filter((f) => !made.has(f));
      if (gone.length) await Promise.all(gone.map(get));
    }
    return () => link(file);
  };
  const load = async (file: string, needs: readonly string[]): Promise<Exports> => (await bring(file, needs))();
  /** A pack calls this when it runs. The first copy of a file stays. `near`: features that are in the pack <name>-near. */
  const pack = (name: string, factories: Record<string, Factory>, near: readonly string[] = []): void => {
    packs.set(name, Promise.resolve());
    for (const f of near) soon.set(f, name + "-near");
    for (const f in factories) if (!made.has(f)) made.set(f, factories[f]!);
  };
  /** Have this pack here, if it can be had. Never fails: single files do the same. */
  const unpack = (name: string): Promise<unknown> => {
    if (!packs.has(name)) packs.set(name, fetchFile(`pack-${name}`).catch(() => packs.delete(name)));
    return packs.get(name)!;
  };
  return { bring, load, unpack, use: Object.assign(use, { load, pack }) }; // the build turns a feature's import("./editor") into __rx.load("avatar/editor", [...])
}
