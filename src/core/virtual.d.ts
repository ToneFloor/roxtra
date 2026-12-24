// Tables written by build/tables.mjs from the area folders. Never edited by hand, never committed.
declare module "rx:settings" {
  /** The codes (settings/code.ts) of the switches that start off. All others start on. */
  export const OFF: ReadonlySet<string>;
  export const VALUES: Readonly<Record<string, string | number>>;
}
declare module "rx:limits" {
  export const CHOICES: Readonly<Record<string, readonly string[]>>;
  export const RANGES: Readonly<Record<string, readonly [number, number]>>;
  export const COLORS: readonly string[];
  export const ACCOUNT: readonly string[];
  /** Every switch, packed: "peek:enabled,outfits games:badges". */
  export const SWITCHES: string;
  export const RISK: Readonly<Record<string, "acts-on-account" | "background" | "launches">>;
  export const SAFETY: Readonly<Record<string, "keep-on" | "keep-low">>;
}
declare module "rx:features" {
  /** Pages without a feature of their own. All others have a list, a small file (f/page-<name>.js), so no page carries another page's. "all": the features of every page. */
  export const BARE: readonly (import("./pages").PageName | "all")[];
}
declare module "rx:worker" {
  export const MODULES: readonly (import("./worker/shell").WorkerModule | readonly import("./worker/shell").WorkerModule[])[];
  /** Names of the worker parts, "area/name". */
  export const PARTS: readonly string[];
}
/** true only in `node build.mjs --test`: closed roots are open and tests can reach in. The release build fails if any of that is in it. */
declare const __RX_TEST__: boolean;
/** The folder of the files that come on demand: f/ and the version. */
declare const __RX_F__: string;
