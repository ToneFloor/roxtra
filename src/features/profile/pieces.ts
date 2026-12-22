// Parts of one box that are switched one by one while the box stays open.

/** `load` gets `live`: false once the part was switched off (or on again) since. Ask it before drawing an answer. */
/** `on` may name what is wanted instead of saying yes: another name loads again. */
export type Piece = { on: () => boolean | string; load: (live: () => boolean) => void; clear: () => void };

/** Call the result now and after every change of a setting: it touches only the parts that changed. `over`: the box is gone, every part ends. */
export function pieces(list: readonly Piece[]): (over?: boolean) => void {
  const turn = list.map(() => 0), was: (boolean | string)[] = list.map(() => false);
  return (over = false) => list.forEach((p, i) => {
    const on = !over && p.on();
    if (on === was[i]) return;
    was[i] = on;
    const mine = ++turn[i]!;
    if (on) p.load(() => turn[i] === mine); else p.clear();
  });
}
