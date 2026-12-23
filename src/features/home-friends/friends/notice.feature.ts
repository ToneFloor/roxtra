// "2 people are no longer your friends": compares your friends list with the one from your last visit. One request per visit to the page.
// The list itself (gone.ts) is only fetched when there is somebody on it.
import type { Feature, Start } from "../../../core";
import { onSaved } from "../data/saved.shared";
import type { GoneEntry } from "../data/track";
import { CARD, owner } from "./cards";
import { onGrid, type Grid } from "./tab.shared";

export const feature: Feature = { on: { all: ["friends.categorize", "friends.unfriendNotice"] }, pages: ["friends"], when: { near: CARD } };

export const start: Start = async (ctx) => {
  const me = await owner(ctx);
  if (!me || ctx.signal.aborted) return;
  let grid: Grid | null = null, gone: readonly GoneEntry[] = [], asked = false, notice: Promise<typeof import("./gone")> | null = null;
  const draw = () => {
    if (!grid || (!gone.length && !notice)) return;
    notice ??= import("./gone");
    notice.then((m) => { if (!ctx.signal.aborted) m.showGone(ctx, grid, me, gone); }, () => { notice = null; });
  };
  const known = async () => { gone = (await (await import("../data/store.shared")).readTracking(me)).gone; draw(); };
  onSaved(ctx, me, { track() { known().catch(() => {}); } }); // not ours to read: the list on screen stays
  onGrid(ctx, (g) => {
    grid = g;
    if (!g) return;
    if (asked) return void known().catch(() => {});
    asked = true;
    void ctx.again(async () => { // no answer, or a list we can't read: nothing is compared and nothing is written
      await known(); // what we already knew, at once
      const now = await (await import("../data/api.shared")).friendsOf(ctx, me, true); // an answer from before an unfriend would list that person as gone next time
      if (!ctx.signal.aborted) await (await import("../data/store.shared")).trackVisit(me, now); // the store tells us what changed
    });
  });
};
