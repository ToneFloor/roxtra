// Reading this area's saved data, and hearing about every change. Small, because pages start with it: the edits are in store.shared.ts.
import type { Ctx } from "../../../core";
import { adopt, readFor, watchFor } from "../../../core/store";
import { CATS, normalizeCats, type CategoryState } from "./cats";
import { normalizePins, PINS } from "./pins";
import { TRACK } from "./track";


export type Key = typeof PINS | typeof CATS | typeof TRACK;
/** 0.7 kept these lists without an account. The first signed-in one got them; the marks are the ones 0.8.0 wrote. */
export const own = (me: number, key: Key): Promise<void> => key === CATS ? adopt(me, "tg", [CATS]) : adopt(me, "fr", [PINS, TRACK]);
export async function readMine(me: number, key: Key): Promise<unknown> { await own(me, key); return (await readFor(me, [key]))[key]; }
export const readPins = async (me: number): Promise<number[]> => normalizePins(await readMine(me, PINS));
export const readCats = async (me: number): Promise<CategoryState> => normalizeCats(await readMine(me, CATS));

/** `run` after a change in any tab, ours included, until the feature stops. */
export function onSaved(ctx: Pick<Ctx, "undo">, me: number, run: { pins?(p: number[]): void; cats?(s: CategoryState): void; /** Read it again: the rules for it are not here. */ track?(): void }): void {
  const when = (key: Key, go: (v: unknown) => void) => ctx.undo(watchFor(me, [key], (now) => go(now[key])));
  if (run.pins) when(PINS, (v) => run.pins!(normalizePins(v)));
  if (run.cats) when(CATS, (v) => run.cats!(normalizeCats(v)));
  if (run.track) when(TRACK, () => run.track!());
}
