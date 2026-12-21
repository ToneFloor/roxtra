// "2 people are no longer your friends": compares your friends list with the one from your last visit. One request per visit to the page.
// The list itself (gone.ts) is only fetched when there is somebody on it.
import type { Feature, Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { onSaved, readTracking, trackVisit } from "../data/store.shared";
import type { GoneEntry } from "../data/track";
import { ownPage } from "./cards";
import { onGrid, type Grid } from "./tab.shared";

export const feature: Feature = { on: { all: ["friends.categorize", "friends.unfriendNotice"] }, pages: ["friends"], when: "idle" };

export const start: Start = async (ctx) => {
  const me = ownPage() ? await whoIs(ctx) : null;
  if (!me || ctx.signal.aborted) return;
  let grid: Grid | null = null, gone: readonly GoneEntry[] = [], asked = false, notice: Promise<typeof import("./gone")> | null = null;
  const draw = () => {
    if (!grid || (!gone.length && !notice)) return;
    notice ??= import("./gone");
    notice.then((m) => { if (!ctx.signal.aborted) m.showGone(ctx, grid, me, gone); }, () => { notice = null; });
  };
  onSaved(ctx, me, { track(t) { gone = t.gone; draw(); } });
  onGrid(ctx, (g) => {
    grid = g;
    if (!g) return;
    void (async () => {
      gone = (await readTracking(me)).gone; draw(); // what we already knew, at once
      if (asked) return;
      asked = true;
      const { friendsOf } = await import("../data/api.shared");
      const now = await friendsOf(ctx, me);
      if (!ctx.signal.aborted) await trackVisit(me, now); // the store tells us what changed
    })().catch(() => {}); // no answer, or a list we can't read: nothing is compared and nothing is written
  });
};
