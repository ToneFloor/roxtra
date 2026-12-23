// What Roblox has saved right now. Apart from saved.ts, so the first screen reads your avatar without loading the code that changes it.
import { readAvatar, readRules, UnreadableError } from "../../look/read";
import { isObj, posInt, type Look, type Rules, type WAsset } from "../../look/types";
import { freshViewer, read, type Life } from "../../net";
import { BACKGROUND_TYPE, type Doc } from "./state";

/** The same two requests as wornNow and getRules of api/avatar.shared.ts (a test compares them). */
export const WORN_URL = "https://avatar.roblox.com/v2/avatar/avatar", LIMITS_URL = "https://avatar.roblox.com/v1/avatar-rules";
const wornNow = (life: Life, hidden: boolean): Promise<Look> => read(life, WORN_URL, { parse: readAvatar, fresh: true, private: true, retry: false, hidden });
export const rulesNow = (life: Life): Promise<Rules> => read(life, LIMITS_URL, { parse: readRules, maxAge: 3_600_000, retry: false });

export const V4_URL = "https://avatar.roblox.com/v4/avatar?selectionTypes=0&selectionTypes=1&selectionTypes=2&selectionTypes=3&selectionTypes=4&selectionTypes=5&selectionTypes=6";
/** null: no background. undefined: the answer does not say. */
export function readBackground(raw: unknown): WAsset | null | undefined {
  const c = isObj(raw) ? raw.avatarConfigurations ?? raw.outfitConfigurations : null;
  if (!isObj(c)) return undefined;
  if (c.background === undefined || c.background === null) return null;
  const a = isObj(c.background) ? c.background.backgroundAsset : undefined;
  if (a === null) return null;
  if (!isObj(a)) return undefined;
  if (a.id === 0) return null;
  const id = posInt(a.id);
  return id ? { id, name: typeof a.name === "string" && a.name ? a.name.slice(0, 200) : `#${id}`, assetType: { id: BACKGROUND_TYPE, name: "AvatarBackground" } } : undefined;
}
const v4Now = (life: Life, hidden: boolean): Promise<unknown> => read(life, V4_URL, { parse: (x) => x, fresh: true, private: true, retry: false, hidden });
/** An answer we must not use, in our own words. The writer passes them on as they are. */
const no = (text: string, status = 401): UnreadableError => Object.assign(new UnreadableError(""), { message: text, status });
/** What `me` has on. Strict on the look: it throws when the answer can't be read, belongs to another account by now, or suddenly has nothing in it while
 *  `had` has (a sick server must never become "take everything off"). Modest on the background: undefined when Roblox does not say.
 *  `hidden`: for a Save, which must not wait for a tab out of sight: nobody else can change the avatar meanwhile. */
export async function docNow(life: Life, me: number, had?: Doc, hidden = false): Promise<Doc> {
  const [look, bg] = await Promise.all([wornNow(life, hidden), v4Now(life, hidden).then(readBackground, () => undefined)]), who = await freshViewer(life);
  if (who === undefined) throw no("Roblox couldn't say who is logged in, so nothing was changed. Try again.", 0);
  if (who !== me) throw no("You switched accounts. Reload the page to go on.");
  if (!look.assets.length && had?.look.assets.length) throw no("Roblox says you wear nothing. That is not what the editor loaded, so nothing was changed. Try again, or reload the page.");
  return { look, bg };
}
