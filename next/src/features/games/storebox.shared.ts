// The box on top of the Store tab, shared by its parts: passes (store.feature.ts) and what you spent (storespent.feature.ts).
import type { Ctx } from "../../core";
import { whole } from "./words";

export const robux = (n: number): string => `R$ ${whole(Math.round(n))}`;
export type StoreBox = {
  /** Roblox's pane, or our own where Roblox has none. */
  readonly store: HTMLElement; readonly host: HTMLElement;
  /** The buttons. The passes take them into their own bar; `home` puts them back into the box's. */
  readonly tools: HTMLElement; readonly main: HTMLElement; readonly below: HTMLElement;
  home(): void;
  /** After adding or taking away: a box with nothing in it is not shown. */
  fit(): void;
};
let box: StoreBox | null = null;
const waiting = new Set<(b: StoreBox) => void>();
/** For storebar.feature.ts only. The result takes it away again. */
export function setStoreBox(b: StoreBox): () => void {
  box = b;
  for (const go of [...waiting]) go(b);
  return () => { if (box === b) box = null; };
}
/** The box, now or once it is there. null: the feature stopped first. A box on its way out (inert) is not used. */
export const storeBox = (ctx: Ctx): Promise<StoreBox | null> => box && !box.host.inert ? Promise.resolve(box) : new Promise((done) => {
  waiting.add(go);
  ctx.undo(() => { waiting.delete(go); done(null); });
  function go(b: StoreBox) { waiting.delete(go); done(b); }
});
