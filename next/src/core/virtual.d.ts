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
  export const SWITCHES: readonly string[];
}
declare module "rx:features" {
  /** Features for every page. The others are in one small file per page (f/page-<name>.js), so no page carries another page's list. */
  export const EVERYWHERE: readonly import("./types").Row[];
  /** Pages that have such a file. */
  export const LISTED: readonly import("./pages").PageName[];
  /** One regular expression with a named group per page. */
  export const PATTERN: string;
}
declare module "rx:worker" {
  export const MODULES: readonly import("./worker/shell").WorkerModule[];
}
