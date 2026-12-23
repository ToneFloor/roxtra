// After you create a private server on a game page: may your friends join it? Always asked, and only about a server that was not there before.
import type { Feature, Start } from "../../../core";
import { read, sleep, viewer } from "../../../core/net";
import { elsewhere } from "../../../core/pages";
import { seenServer } from "./details";
import { serversOf } from "./lists";
import { psUrl } from "./parse";

export const feature: Feature = { on: "servers.psAutoFriends", pages: ["game"], when: "idle" };

/** ms between the looks after a hint: Roblox's list lags by some seconds, and most of the time the second look has it. 14 s in all. */
const LOOKS = [1000, 2500, 4000, 6500];
const CREATED = /^https:\/\/games\.roblox\.com\/v1\/games\/vip-servers\/\d+$/;

export const start: Start = async (ctx) => {
  const me = viewer(), place = ctx.page.id;
  if (!me || !place) return;
  const tell = async (text: string, good = false) => { const { toast } = await import("../../../ui/toast.shared"); if (!ctx.signal.aborted) toast({ text, kind: good ? "good" : "info", ms: 8000 }); };
  /** Your servers of this game; null: the list is not complete, so it proves nothing. */
  const mine = async (): Promise<string[] | null> => { const got = await serversOf(ctx, place, true); return got.complete ? got.rows.filter((r) => r.ownerId === me).map((r) => r.id) : null; };
  let before: Set<string> | null = null;

  async function offer(id: string): Promise<void> {
    const seen = () => read(ctx, psUrl(Number(id)), { parse: (raw) => seenServer(raw, id), fresh: true, private: true, retry: false });
    const [now, io] = await Promise.all([seen(), import("./io")]).catch(() => [null, null] as const);
    if (ctx.signal.aborted) return;
    if (!now || !io) return tell("Your new private server can't be read yet. Let friends in from its own settings.");
    if (now.d.friendsAllowed) return;
    let left = false;
    ctx.on(navigation, "currententrychange", (e) => { left ||= elsewhere(e as NavigationCurrentEntryChangeEvent); }); // before the dialog's own listener, which closes the question on this
    const ask = () => io.change(ctx, "servers.psAutoFriends", now.ps, { kind: "friends", on: true }, me!, async () => (await seen())?.ps ?? null);
    let r = await ask();
    if (r.state === "cancelled" && left && !ctx.signal.aborted) r = await ask(); // the page's new address closed the question, not the user: once more
    if (r.state !== "cancelled") await tell(r.state === "done" ? "Friends can join your new private server." : r.text, r.state === "done");
  }
  /** `early`: the hint came before the first list was there, so the new server may already be in it. */
  async function look(early: boolean): Promise<void> {
    const unsure = () => tell("ROXTRA can't tell which private server is new. Let friends in from its own settings.");
    for (const ms of LOOKS) {
      await sleep(ctx, ms);
      const now = await mine();
      if (!now) continue;
      if (!before && !now.length) { before = new Set(); continue; } // none at all yet: whatever comes next is new
      const had = before, fresh = had ? now.filter((id) => !had.has(id)) : [];
      before = new Set([...(had ?? []), ...now]);
      if (!had) return unsure();
      if (fresh.length) { for (const id of fresh) await offer(id); return; }
    }
    if (early && before?.size) await unsure();
  }

  const note = async () => { if (!before) { const now = await mine(); before ??= now && new Set(now); } };
  let turn = note().catch(() => {}), hinted = false; // one after the other, the first list before all
  for (const ms of [15_000, 60_000]) ctx.after(ms, () => { if (!before && !hinted) turn = turn.then(note).catch(() => {}); }); // the first list did not come
  const observer = new PerformanceObserver((seen) => {
    for (const e of seen.getEntriesByType("resource") as PerformanceResourceTiming[]) {
      // creating takes a press on the page; without one, or with a refusal, it was the page reading something
      if (!CREATED.test(e.name.split("?")[0]!) || e.responseStatus >= 400 || !navigator.userActivation.hasBeenActive) continue;
      const early = !before;
      hinted = true;
      turn = turn.then(() => look(early)).catch(() => {}); // a failed reading is quiet and stops no later one
    }
  });
  observer.observe({ type: "resource" });
  ctx.undo(() => observer.disconnect());
};
