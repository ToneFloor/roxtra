// An outfit as it can be worn today: read fresh, without the items Roblox deleted. Reads only.
import { badgeText, itemLine, withoutAssets } from "../look/repair";
import type { Look, WAsset } from "../look/types";
import type { Life } from "../net";
import { getOutfit } from "./avatar.shared";
import { inspect } from "./broken";

export type Wearable = { name: string; look: Look; bad: WAsset[]; /** For the question, when something is left out. */ note: string };
export async function wearable(life: Life, id: number): Promise<Wearable> {
  const { look, name } = await getOutfit(life, id, true);
  let bad: WAsset[] = [];
  try { bad = (await inspect(life, id)).bad; } catch { /* not known: Roblox names what it refuses */ }
  return { name, look: bad.length ? withoutAssets(look, bad) : look, bad, note: bad.length ? `${badgeText(bad.length)}, so left out: ${bad.map(itemLine).join(", ")}` : "" };
}
