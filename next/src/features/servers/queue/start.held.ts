// "Queue to join" on a friend's profile. Off by default. The card and the queue itself are in card.ts.
// HELD: the profile page has no room for this feature's line in the list (65 bytes). Rename to queue.feature.ts to switch it on.
import type { Feature, Start } from "../../../core";
import { read, viewer } from "../../../core/net";

export const feature: Feature = { on: "queueJoin.enabled", pages: ["profile"], when: "idle" };
export const start: Start = async (ctx) => {
  const uid = ctx.page.id, me = viewer();
  if (!uid || !me || me === uid) return;
  // only a friend shows up in the server list that proves there is a seat
  const friend = await read(ctx, `https://friends.roblox.com/v1/users/${me}/friends/statuses?userIds=${uid}`, { private: true, parse: (raw) => {
    const list = (raw as { data?: unknown } | null)?.data;
    return Array.isArray(list) && list.some((r) => r?.id === uid && r.status === "Friends");
  } }).catch(() => false);
  if (friend && !ctx.signal.aborted) await (await import("./card")).queueCard(ctx, uid);
};
