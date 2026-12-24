// Watch the body walk, run, jump and so on. Only a look at it: nothing is changed.
import { openMenu } from "../../../../../ui/float.shared";
import type { Editor } from "../app";
import type { Move } from "../engine";

export const R6: readonly Move[] = ["idle", "walk", "climb", "jump", "fall"], R15: readonly Move[] = ["idle", "walk", "run", "climb", "swim", "jump", "fall"];
export const label = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
export function playMenu(e: Editor, anchor: HTMLElement): void {
  const now = e.stage.engine?.playing, all = e.store.look.type === "R6" ? R6 : R15;
  openMenu(anchor, { label: "Play an animation", items: [...all.map((a) => ({ label: label(a), checked: !!now && "move" in now && now.move === a, onPress: () => e.stage.play({ move: a }) })), "line", { label: "Jump once", hint: "Space", onPress: () => e.stage.engine?.jump() }] });
}
