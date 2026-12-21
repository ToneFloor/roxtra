// Loads this area's bigger pieces when somebody needs them, on any page, without the pages that never do paying for them.
// A piece is a feature with `when: { near: lateMark("name") }` that calls provide(). late("name") puts a 1 px marker on screen, the core sees it
// and loads that feature. (Once the core can load a file on demand by itself, only this file changes.)
import type { Ctx } from "../../core";
import type { LateParts } from "./public.shared";

type Name = keyof LateParts;
const here = new Map<Name, LateParts[Name]>(), waiting = new Map<Name, Set<() => void>>();

export const lateMark = (name: Name): string => `[data-rx-late="avatar-${name}"]`;
/** Stays for the page's life; a later page of the same visit asks again, because features stop with their page. */
export function provide<N extends Name>(ctx: Ctx, name: N, part: LateParts[N]): void {
  here.set(name, part);
  ctx.undo(() => { if (here.get(name) === part) here.delete(name); });
  for (const go of [...waiting.get(name) ?? []]) go();
}
const MAX_WAIT = 10_000;
/** Rejects with a sentence for the user. */
export function late<N extends Name>(name: N): Promise<LateParts[N]> {
  const now = here.get(name) as LateParts[N] | undefined;
  if (now) return Promise.resolve(now);
  return new Promise((resolve, reject) => {
    const mark = document.createElement("div"), set = waiting.get(name) ?? new Set();
    const end = () => { clearTimeout(timer); set.delete(go); mark.remove(); };
    const go = () => { end(); resolve(here.get(name) as LateParts[N]); };
    const timer = setTimeout(() => { end(); reject(new Error("This part of ROXTRA did not load. Try again, or reload the page.")); }, MAX_WAIT);
    waiting.set(name, set.add(go));
    mark.setAttribute("data-rx-late", `avatar-${name}`);
    mark.setAttribute("aria-hidden", "true");
    mark.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none";
    document.body.append(mark);
  });
}
