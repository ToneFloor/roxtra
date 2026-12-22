// Worker code that is only loaded when it is used: `await import("./runtime")` in a worker file. The build makes f(actory) files, w/<area>-<name>.js.
// Chromium has no import() in a worker, and importScripts() works later only for files that were already imported while this version was being
// installed. So every part is fetched once then (it just puts its factory here), and later runs on demand. Firefox lists them in the manifest.
import { PARTS } from "rx:worker";
import type { Lookup } from "../loader";

type Exports = Record<string, unknown>;
declare function importScripts(...files: string[]): void;

export function startParts(use: Lookup): void {
  const made = new Map<string, (use: Lookup) => Exports>(), live = new Map<string, Exports>();
  const file = (name: string) => `/w/${name.replace("/", "-")}.js`;
  Object.assign(globalThis, {
    __rxPut: (name: string, factory: (use: Lookup) => Exports) => { made.set(name, factory); },
    async __rxPart(name: string): Promise<Exports> {
      let x = live.get(name);
      if (x) return x;
      try { if (!made.has(name)) importScripts(file(name)); } catch { /* said below */ }
      const f = made.get(name);
      if (!f) throw new Error("Part of ROXTRA did not load. Reload ROXTRA on your browser's extensions page.");
      live.set(name, x = f(use));
      return x;
    },
  });
  // not fatal: the version would not install at all, and only this part would be missing
  if (PARTS.length && typeof importScripts === "function") addEventListener("install", () => { for (const p of PARTS) try { importScripts(file(p)); } catch (e) { console.warn("ROXTRA part", p, e); } });
}
