// Which animation file belongs to which movement: from the worn movement items, else Roblox's own. Runs in the worker.
import type { Look, WAsset } from "../../look/types";
import type { Ref } from "./body";
import { fileOf, num, str, within, type Inst } from "./rbxm";

/** Animation files with their weights, by movement name. */
export type Moves = Record<string, [id: number, weight: number][]>;
/** The worn movement items, and what each can change. */
const GIVES: Record<number, string[]> = { 48: ["climb"], 50: ["fall"], 51: ["idle", "pose"], 52: ["jump"], 53: ["run"], 54: ["swim", "swimidle"], 55: ["walk"], 56: ["pose"], 78: ["mood"] };
/** The mood Roblox gives a face that has none. */
export const MOOD = 114302219876492;
const OWN: Record<"R6" | "R15", Moves> = {
  R15: { mood: [[MOOD, 1]], pose: [[10921261056, 1]], idle: [[507766388, 9], [507766666, 1]], walk: [[913402848, 1]], run: [[913376220, 1]], jump: [[507765000, 1]], fall: [[507767968, 1]], climb: [[507765644, 1]], swim: [[913384386, 1]], swimidle: [[913389285, 1]], tool: [[507768375, 1]] },
  R6: { mood: [[MOOD, 1]], idle: [[180435571, 9], [180435792, 1]], walk: [[180426354, 1]], run: [[180426354, 1]], jump: [[125750702, 1]], fall: [[180436148, 1]], climb: [[180436334, 1]], tool: [[182393478, 1]], dance1: [[182435998, 1], [182491037, 1], [182491065, 1]], dance2: [[182436842, 1], [182491248, 1], [182491277, 1]], dance3: [[182436935, 1], [182491368, 1], [182491423, 1]] },
};

/** `first` hears the file each movement starts with and the item it is from (0: Roblox's own), as soon as nothing can change it any more. */
export async function movesOf(look: Look, model: (id: Ref) => Promise<Inst[]>, lost: (id: number) => void, first: (name: string, id: number, of: number) => void = () => {}): Promise<Moves> {
  const type = look.type === "R6" ? "R6" : "R15", out: Moves = { ...OWN[type] }, worn = look.assets.filter((a) => GIVES[a.assetType.id] && (type === "R15" || a.assetType.id === 78));
  const say = (names: string[], but?: WAsset) => { for (const n of names) if (out[n] && !worn.some((a) => a !== but && GIVES[a.assetType.id]!.includes(n))) first(n, out[n][0]![0], but?.id ?? 0); }; say(Object.keys(out));
  await Promise.all(worn.map(async (a) => {
    const found: Moves = {}; try { for (const i of within(await model(a.id))) if (i.cls === "Animation" && i.up) { const id = fileOf(str(i, "AnimationId")), w = i.kids.find((k) => k.name === "Weight"); if (typeof id === "number") (found[i.up.name.toLowerCase()] ??= []).push([id, w ? num(w, "Value", 1) : num(i, "Weight", 1)]); } } catch { lost(a.id); say(GIVES[a.assetType.id]!, a); return; }
    if (!Object.keys(found).length) lost(a.id);
    for (const [name, list] of Object.entries(found)) out[name] = list.sort((x, y) => y[1] - x[1]); say(GIVES[a.assetType.id]!, a);
  }));
  return out;
}
/** An emote or an animation file: the file that holds the movement, and the moment its maker chose for pictures. */
export async function movement(ref: Ref, model: (id: Ref) => Promise<Inst[]>): Promise<{ roots: Inst[]; keyframe?: number; seconds?: number } | null> {
  const roots = await model(ref), a = [...within(roots)].find((i) => i.cls === "Animation"); if (!a) return { roots };
  const to = fileOf(str(a, "AnimationId")), value = (n: string) => { const v = a.kids.find((k) => k.name === n)?.props.get("Value"); return typeof v === "number" ? v : undefined; }; if (to === null) return null;
  const keyframe = value("ThumbnailKeyframe"), seconds = value("ThumbnailTime");
  return { roots: await model(to), ...(keyframe !== undefined ? { keyframe } : seconds !== undefined ? { seconds } : {}) };
}
