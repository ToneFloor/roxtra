// The examples: drawn from the settings as they are now, or as they would be with this one on. Nothing here saves anything.
import { url } from "../view/parts";
import { hiddenParts, type Get, type Part } from "../../look/public";
import { togglePreset } from "../../look/public";
import type { Opt, Value, Values } from "../model";
import { blocker } from "../model";
import type { Previews } from "../view/parts";
import { createData, type AccountData, type Ask } from "./data";
import { cast, h } from "./draw";
import { sceneOf } from "./scenes";
import CSS from "./css";

export type PreviewEnv = { map: ReadonlyMap<string, Opt>; signal: AbortSignal; values(): Values; ask: Ask | null };

/** The settings the example is drawn with, and whether the setting is off now. */
export function exampleValues(id: string, cur: Values, map: ReadonlyMap<string, Opt>): { values: Values; off: boolean } {
  const o = map.get(id);
  if (!o) return { values: cur, off: false };
  const off = !!blocker(o, cur, map) || (o.type === "toggle" && cur[id] !== true) || (id === "streamer.preset" && cur[id] === "off");
  if (!off) return { values: cur, off };
  const next: Record<string, Value> = { ...cur };
  for (let x: Opt | undefined = o; x; x = x.parent ? map.get(x.parent) : undefined) if (x.type === "toggle") next[x.id] = true;
  if (o.requires) next[o.requires] = true;
  if (id === "streamer.preset") next[id] = togglePreset(cur[id], cur["streamer.last"]);
  return { values: next, off };
}
/** What streamer mode hides on Roblox while this example can still show a sample of it. */
export function maskText(id: string, part: Part | undefined, hidden: readonly Part[]): string | null {
  const what = part === "trades" ? (hidden.includes("trades") ? "values on the standard Trades page" : hidden.includes("roxtra") ? "the Trade insights panel" : null)
    : part && hidden.includes(part) ? (id === "playtime.chip" ? "playtime on game pages" : "this on Roblox") : null;
  return what && `Streamer mode masks ${what}. Only sample data appears here.`;
}

let pictures: readonly string[] | null = null, fetching = false;
export function previews({ map, signal, values, ask }: PreviewEnv): Previews {
  const drawn = new Map<HTMLElement, string>();
  const again = () => { if (signal.aborted) return; for (const [box, id] of drawn) if (box.isConnected) paint(id, box, values()); else drawn.delete(box); };
  const data: AccountData | null = ask && createData(ask, again);
  /** Only when a sample is really shown. Without them the frames stay empty, which is fine. */
  const samples = () => {
    if (!pictures && !fetching) { fetching = true; fetch(url("settings-pictures.json")).then((r) => r.json() as Promise<string[]>).then((p) => { pictures = p; again(); }, () => { fetching = false; }); }
    return pictures;
  };
  function paint(id: string, box: HTMLElement, cur: Values): void {
    const scene = sceneOf(id), o = map.get(id);
    if (!scene || !o) return;
    const { values: v, off } = exampleValues(id, cur, map), now = hiddenParts(((k: string) => cur[k]) as Get);
    // streamer mode hides the account on Roblox, so its examples keep to the samples too
    const c: ReturnType<typeof cast> = cast(now.length ? null : data, () => (c.wait ? null : samples()));
    const card = scene.draw(v, id, c, hiddenParts(((k: string) => v[k]) as Get));
    const says = off && id === "streamer.preset" ? `${o.choices?.find((x) => x.value === v[id])?.label ?? ""} preview` : off ? "Preview if enabled" : "Example", masked = maskText(id, scene.part, now);
    box.classList.toggle("is-off", off);
    // while the account's data is on its way: the same card, empty, so it does not jump and nobody else's name flashes
    card.classList.toggle("waits", c.wait);
    box.replaceChildren(h("style", null, CSS), h("div", { class: "example-title" }, h("b", null, o.title), h("span", null, says)), card, ...(masked ? [h("p", { class: "mask-note" }, masked)] : []));
  }
  signal.addEventListener("abort", () => drawn.clear(), { once: true });
  return {
    draw(id, box, cur) { drawn.set(box, id); paint(id, box, cur); },
    sync(cur) { for (const [box, id] of drawn) if (box.isConnected) paint(id, box, cur); else drawn.delete(box); },
    drop(box) { drawn.delete(box); },
  };
}
