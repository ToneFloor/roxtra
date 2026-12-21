// Heavy parts load on the first press: `want` puts a 1 px marker in the page, the core sees it and starts the feature behind it, and that
// feature answers with `provide`. A page script could add a marker too: all that does is load a file.
import type { Ctx } from "../../core";
import type { Srv } from "./game/model.shared";
import type { ServerStore } from "./game/store.shared";
import type { createJoin, JoinOptions, JoinResult } from "./launch/guard";

export type Parts = {
  /** Starts Roblox, and says things in a toast. */
  join: { join: ReturnType<typeof createJoin>; say(text: string): void };
  /** The quick join menu under Play. */
  menu: { toggle(anchor: HTMLElement): void };
  /** The private servers block, below the tools of the list. */
  private: { block(ctx: Ctx, store: ServerStore): HTMLElement };
  /** Where servers are: a line on every card, and its own buttons. `shown`: what "Show regions" asks about. */
  region: { cell(s: Srv): HTMLElement; readonly bar: HTMLElement; shown(list: readonly Srv[]): void };
  /** The Play button with the user's play mode. Only there while a mode is set. */
  play: { play(press: JoinOptions["press"]): Promise<JoinResult> };
};
type Name = keyof Parts;
type Door = { part?: unknown; waits: Set<(p: never) => void>; mark?: HTMLElement };
const doors = new Map<Name, Door>();
const door = (name: Name): Door => { let d = doors.get(name); if (!d) doors.set(name, d = { waits: new Set() }); return d; };

export const lateMark = <N extends Name>(name: N): `[data-rx-late="servers-${N}"]` => `[data-rx-late="servers-${name}"]`;
/** The part, if it is here already. */
export const have = <N extends Name>(name: N): Parts[N] | undefined => doors.get(name)?.part as Parts[N] | undefined;
/** Rejects when it does not come within 10 seconds. */
export function want<N extends Name>(name: N): Promise<Parts[N]> {
  const d = door(name);
  if (d.part) return Promise.resolve(d.part as Parts[N]);
  return new Promise((ok, no) => {
    const got = (p: Parts[N]) => { clearTimeout(timer); ok(p); };
    const timer = setTimeout(() => { d.waits.delete(got); d.mark?.remove(); no(new Error(`ROXTRA could not load its ${name} part`)); }, 10_000);
    d.waits.add(got);
    if (d.mark?.isConnected) return;
    const mark = d.mark = document.createElement("i");
    mark.setAttribute("data-rx-late", `servers-${name}`); mark.setAttribute("aria-hidden", "true");
    mark.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none";
    document.body.append(mark);
  });
}
/** Called by the feature behind it. Gone with that feature. */
export function provide<N extends Name>(ctx: Pick<Ctx, "undo">, name: N, part: Parts[N]): void {
  const d = door(name);
  d.part = part; d.mark?.remove();
  for (const got of d.waits) got(part as never);
  d.waits.clear();
  ctx.undo(() => { if (d.part === part) delete d.part; });
}
