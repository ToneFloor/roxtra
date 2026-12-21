// Loads features and shared files. Each file is a factory, `export default $ => ({...})`, and never imports another one: the core fetches
// everything a feature needs side by side, then links it here. So shared code runs once per page, and files can hide behind a per-session address.
type Exports = Record<string, unknown>;
export type Lookup = (file: string, name: string) => unknown;
type Factory = (use: Lookup) => Exports;

export function createLoader(core: Exports, fetchFile: (file: string) => Promise<{ default: Factory }>) {
  const files = new Map<string, Promise<Factory>>(), ready = new Map<string, Exports>([["core", core]]), made = new Map<string, Factory>();
  const get = (file: string): Promise<Factory> => {
    let p = files.get(file);
    if (!p) {
      p = fetchFile(file).then((m) => { made.set(file, m.default); return m.default; });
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
  /** `needs`: every shared file `file` uses, also through others (the build knows them). */
  const load = async (file: string, needs: readonly string[]): Promise<Exports> => {
    if (!ready.has(file)) await Promise.all([file, ...needs].map(get));
    return link(file);
  };
  return { load, use: Object.assign(use, { load }) }; // the build turns a feature's import("./editor") into __rx.load("avatar/editor", [...])
}
