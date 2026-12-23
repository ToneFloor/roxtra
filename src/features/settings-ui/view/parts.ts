// The pieces both views load when they are first needed. Each is one file in f/ (build.mjs), so the full page and the panel share them.
import type { More, Opt, Values } from "../model";

/** On our own page a plain path: getURL answers with a changing address there (use_dynamic_url), which the page's own script rules refuse. */
export const url = (file: string) => location.protocol.endsWith("extension:") ? `/${__RX_F__}/${file}` : chrome.runtime.getURL(`${__RX_F__}/${file}`);
async function json<T>(file: string): Promise<T> {
  const r = await fetch(url(file));
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  return r.json() as Promise<T>; // our own file, made by the build
}
/** What the build left out because nearly every setting has it. */
export const unpack = (list: readonly Partial<Opt>[]): Opt[] => list.map((o) => ({ type: "toggle", default: false, ...o }) as Opt);
export const loadSettings = async (): Promise<Opt[]> => unpack(await json<Partial<Opt>[]>("settings.json"));

/** Load once; a failed load may be tried again. `again`: the end of a script's address then, because the browser keeps a failed import under the old one. */
export function once<T>(load: (again: string) => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null, tries = 0;
  return () => { if (!p) { p = load(tries ? `?${tries}` : ""); p.catch(() => { p = null; tries++; }); } return p; };
}
export const loadMore = once(() => json<Record<string, More>>("settings-more.json"));

export type Previews = {
  /** Draw the example of one setting. Draws it again by itself when the account's own data arrives. */
  draw(id: string, box: HTMLElement, cur: Values): void;
  /** These settings changed: bring what is on screen up to date. */
  sync(cur: Values): void;
  /** `box` is gone or empty now. */
  drop(box: HTMLElement): void;
};
export const loadPreviews = once(async (again) => (await import(url("settings-previews.js") + again)) as typeof import("../previews/index"));
export const loadManage = once(async (again) => (await import(url("settings-manage.js") + again)) as typeof import("./manage"));
