// Windows and editors load when somebody opens them. A window is a feature with `when: { near: lateMark("name") }` that calls `provide`.
// `open("name", data)` puts a 1 px marker on screen, the core sees it and loads that feature. Same idea as avatar's late.shared.ts.
// Nothing here acts on the account: opening is all a page script could cause.
import type { Ctx } from "../../core";

export type Windows = {
  layout: { groupId: number; anchor: HTMLElement; moved(): void };
  hidden: { groupId: number; from: Element };
  check: { groupId: number; from: Element };
  leave: { from: Element };
  creator: { from?: Element };
  configure: { groupId: number; me: number; host: HTMLElement };
};
type Name = keyof Windows;
const makers = new Map<Name, (data: never) => void>(), waiting = new Map<Name, { data: unknown; mark: HTMLElement }>();

export const lateMark = <N extends Name>(name: N): `[data-rx-late="communities-${N}"]` => `[data-rx-late="communities-${name}"]`;
export function open<N extends Name>(name: N, data: Windows[N]): void {
  const now = makers.get(name) as ((d: Windows[N]) => void) | undefined;
  if (now) return now(data);
  waiting.get(name)?.mark.remove(); // pressed twice: the last press counts
  const mark = document.createElement("div");
  mark.setAttribute("data-rx-late", `communities-${name}`); mark.setAttribute("aria-hidden", "true");
  mark.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none";
  waiting.set(name, { data, mark });
  document.body.append(mark);
}
/** Called by the window's feature. Runs `make` for the press that loaded it and for every later one. */
export function provide<N extends Name>(ctx: Ctx, name: N, make: (data: Windows[N]) => void): void {
  makers.set(name, make as (data: never) => void);
  ctx.undo(() => { if (makers.get(name) === make) makers.delete(name); });
  const first = waiting.get(name);
  waiting.delete(name); first?.mark.remove();
  if (first) make(first.data as Windows[N]);
}
