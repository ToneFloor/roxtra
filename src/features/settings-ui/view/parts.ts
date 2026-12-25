// The pieces both views load when they are first needed. Each is one file in f/ (build.mjs), so the full page and the panel share them.
import type { More, Opt } from "../model";

/** On our own page a plain path: getURL answers with a changing address there (use_dynamic_url), which the page's own script rules refuse. */
const at = (path: string) => location.protocol.endsWith("extension:") ? `/${path}` : chrome.runtime.getURL(path);
export const url = (file: string) => at(`${__RX_F__}/${file}`), clip = (id: string) => at(`clips/${id}.webm`);
/** Home wearing a theme pack that comes with ROXTRA. */
export const packPicture = (id: string): string => at(`clips/pack-${id}.webp`);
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

export const loadManage = once(async (again) => (await import(url("settings-manage.js") + again)) as typeof import("./manage"));
