// Windows load when somebody opens them. A window is a feature with `when: { near: door("name") }` that calls `provide`. `open("name", data)`
// puts a 1 px mark on the screen, the core sees it and loads that feature. Opening is all a page script could cause this way: every action
// inside a window checks the press itself.
import { h, type Ctx } from "../../core";
import type { Trade } from "./trades/store.shared";
import type { Decision, Direction } from "./trades/rules";

export type Doors = {
  insights: { from: Element };
  rules: { box: HTMLElement; signal: AbortSignal };
  decline: { list: Decision[]; direction: Direction; signal: AbortSignal; gone(tradeId: number): void };
  block: { trade: Trade; signal: AbortSignal; gone(tradeId: number): void };
  spending: { from: Element };
  inventory: { uid: number; mode: "inventory" | "favorites"; from: Element | null };
};
type Name = keyof Doors;
const makers = new Map<Name, (d: never) => void>(), waiting = new Map<Name, { data: unknown; mark: HTMLElement }>();

export const door = <N extends Name>(name: N): `[data-rx-door="${N}"]` => `[data-rx-door="${name}"]`;
export function open<N extends Name>(name: N, data: Doors[N]): void {
  const now = makers.get(name) as ((d: Doors[N]) => void) | undefined;
  if (now) return now(data);
  waiting.get(name)?.mark.remove(); // pressed twice: the last press counts
  const mark = h("div", { "data-rx-door": name, "aria-hidden": "true", style: "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none" });
  waiting.set(name, { data, mark });
  document.body.append(mark);
}
/** Runs `make` for the press that loaded this feature and for every later one. */
export function provide<N extends Name>(ctx: Ctx, name: N, make: (d: Doors[N]) => void): void {
  makers.set(name, make as (d: never) => void);
  ctx.undo(() => { if (makers.get(name) === make) makers.delete(name); });
  const first = waiting.get(name);
  waiting.delete(name); first?.mark.remove();
  if (first) make(first.data as Doors[N]);
}
