// Watch the body walk, run, jump and so on. Only a look at it: nothing is changed.
import { openMenu } from "../../../../../ui/float.shared";
import type { Editor } from "../app";

export const R6 = ["idle", "walk", "jump", "fall", "climb"], R15 = ["idle", "walk", "run", "jump", "fall", "swim", "climb"];
export const label = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
export function playMenu(e: Editor, anchor: HTMLElement): void {
  const now = e.stage.engine?.playing, all = e.store.look.type === "R6" ? R6 : R15;
  openMenu(anchor, { label: "Play an animation", items: [...all.map((a) => ({ label: label(a), checked: now === a, onPress: () => e.stage.play(a) })), "line", { label: "Jump", hint: "Space", onPress: () => e.stage.engine?.jump() }] });
}
