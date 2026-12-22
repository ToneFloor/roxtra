// Four buttons of your own in the top bar: friend requests and messages with what is waiting, quick privacy, beta programs. Only icons at first;
// the panels load when a button is pointed at or pressed.
// Adapted from RoValra (GPL-3.0) src/content/features/navigation/{friendsNav,messagesNav,privacyToggles,betaprograms}.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Feature, Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { iLock, iPeople } from "../../../ui/icons";
import type { Part } from "../streamer/parts";
import { topBarButton, type TopBarButton, type TopBarOptions } from "./button.shared";
import { fact } from "./fact";
import { waiting } from "./facts";

const IDS = ["bar.friendsButton", "bar.messagesButton", "bar.privacy", "bar.betaPrograms"] as const;
export const feature: Feature = { on: { any: IDS }, pages: "*", when: "idle" };

/** `hide`: the user does not want this number in the left menu, so not here either. */
type Count = { url: string; hide: "hide.friendCount" | "hide.messageCount"; part: Part };
const panels = () => import("./panels");

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  const ITEMS: Record<typeof IDS[number], TopBarOptions & { count?: Count }> = {
    "bar.friendsButton": { id: "friends", label: "Friend requests", icon: iPeople, href: "/users/friends#!/friend-requests", count: { url: "https://friends.roblox.com/v1/user/friend-requests/count", hide: "hide.friendCount", part: "friends" } },
    "bar.messagesButton": { id: "messages", label: "Messages", icon: "M5.5 6h13a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 16.5v-9A1.5 1.5 0 0 1 5.5 6zM4.5 7.5l7.5 5.5 7.5-5.5", href: "/my/messages/#!/inbox", count: { url: "https://privatemessages.roblox.com/v1/messages/unread/count", hide: "hide.messageCount", part: "chat" } },
    "bar.privacy": { id: "privacy", label: "Quick privacy", icon: iLock, load: panels, open: async (at) => (await panels()).privacy(ctx, me, at) },
    "bar.betaPrograms": { id: "beta", label: "Beta programs", icon: "M9 4.5h6M10.5 4.5v5.7l-5 7.6a1.2 1.2 0 0 0 1 1.7h11a1.2 1.2 0 0 0 1-1.7l-5-7.6V4.5M8 14.5h8", load: panels, open: async (at) => (await panels()).beta(ctx, me, at) },
  };
  const made = new Map<string, { b: TopBarButton; show(): void }>();
  const draw = () => {
    for (const id of IDS) {
      const have = made.get(id), { count, ...item } = ITEMS[id];
      if (!ctx.get(id)) { have?.b.remove(); made.delete(id); continue; }
      if (have) { have.show(); continue; }
      const b = topBarButton(ctx, item);
      let n = 0;
      const show = () => { if (count) b.value(n && !ctx.get(count.hide) ? n > 99 ? "99+" : String(n) : null, count.part, `${n} waiting`); };
      made.set(id, { b, show });
      if (count) void fact(ctx, count.url, waiting, 60_000).then((got) => { n = got ?? 0; if (!ctx.signal.aborted) show(); }); // no answer: no number
    }
  };
  draw();
  ctx.watch([...IDS, "hide.friendCount", "hide.messageCount"], draw);
};
