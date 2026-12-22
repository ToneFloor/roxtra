// Tables written by next/build/tables.mjs from the area folders. Never edited by hand, never committed.
declare module "rx:settings" {
  /** The switches that are on by default, packed: "peek:enabled,outfits games:badges". A switch in neither list is off by default. */
  export const ON: string;
  export const VALUES: Readonly<Record<string, string | number>>;
}
declare module "rx:limits" {
  export const CHOICES: Readonly<Record<string, readonly string[]>>;
  export const RANGES: Readonly<Record<string, readonly [number, number]>>;
  export const COLORS: readonly string[];
  export const ACCOUNT: readonly string[];
  /** The switches that are off by default, packed like ON. Together they are SWITCHES in settings/rules.ts. */
  export const OFF: string;
  export const RISK: Readonly<Record<string, "acts-on-account" | "background" | "launches">>;
  export const SAFETY: Readonly<Record<string, "keep-on" | "keep-low">>;
}
declare module "rx:features" {
  /** Pages with features of their own: their list is a small file (f/page-<name>.js), so no page carries another page's. "all": the features of every page. */
  export const LISTED: readonly (import("./pages").PageName | "all")[];
}
declare module "rx:worker" {
  export const MODULES: readonly (import("./worker/shell").WorkerModule | readonly import("./worker/shell").WorkerModule[])[];
  /** Names of the worker parts, "area/name". */
  export const PARTS: readonly string[];
}
/** true only in `node next/build.mjs --test`: closed roots are open and tests can reach in. The release build fails if any of that is in it. */
declare const __RX_TEST__: boolean;
