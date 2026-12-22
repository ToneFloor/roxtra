// After you create a private server on a game page: asks whether friends may join it. Servers you already had are never touched.
// No script in Roblox's own world: the browser's own list of finished requests says that the page asked Roblox to create one. That is only the hint
// to look. Which server is new comes from Roblox's list, read before and after, and the server itself is read again before the question.
// Derived from RoValra (GPL-3.0) src/content/features/games/autoFriendsAllowed.js @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
import type { Feature, Start } from "../../../core";
import { read, sleep, viewer } from "../../../core/net";
import { serversOf } from "./lists";
import { psUrl } from "./parse";
import { seenServer } from "./details";

export const feature: Feature = { on: "servers.psAutoFriends", pages: ["game"], when: "idle" };
const CREATE = /^https:\/\/games\.roblox\.com\/v1\/games\/vip-servers\/\d+(\?|$)/, LOOKS_MS = [1000, 3000, 6000];

export const start: Start = async (ctx) => {
  const me = viewer(), placeId = ctx.page.id;
  if (!me || !placeId) return;
  /** null: not the whole list, so nothing can be called new. */
  const mine = async () => { const l = await serversOf(ctx, placeId, true); return l.complete ? l.rows.filter((r) => r.ownerId === me).map((r) => r.id) : null; };
  const say = async (text: string, good = false) => (await import("../../../ui/toast.shared")).toast({ text, kind: good ? "good" : "bad" });

  async function offer(id: string): Promise<void> {
    const ask = () => read(ctx, psUrl(Number(id)), { private: true, fresh: true, retry: false, parse: (raw) => seenServer(raw, id)?.ps ?? null }), seen = await ask().catch(() => null);
    if (ctx.signal.aborted || seen?.friendsAllowed) return;
    if (!seen) { await say("Your new private server can't be read yet. Let friends in from its own settings."); return; }
    const { change } = await import("./io"), r = await change(ctx, "servers.psAutoFriends", seen, { kind: "friends", on: true }, me!, ask);
    if (r.text && !ctx.signal.aborted) await say(r.state === "done" ? "Friends can join your new private server." : r.text, r.state === "done");
  }
  let known = await mine();
  async function look(): Promise<void> {
    for (const ms of LOOKS_MS) { // the list can be a moment behind
      await sleep(ctx, ms);
      const now = await mine(), before = known;
      if (!now) continue;
      known = now;
      const fresh = before ? now.filter((id) => !before.includes(id)) : [];
      for (const id of fresh) await offer(id);
      if (!before) await say("ROXTRA can't tell which private server is new. Let friends in from its own settings.");
      if (fresh.length || !before) return;
    }
  }
  let turn: Promise<unknown> = Promise.resolve();
  const seen = new PerformanceObserver((list) => { if (list.getEntries().some((e) => CREATE.test(e.name))) turn = turn.then(look).catch(() => {}); });
  if (ctx.signal.aborted) return;
  seen.observe({ type: "resource" });
  ctx.undo(() => seen.disconnect());
};
