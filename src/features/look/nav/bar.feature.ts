// Up to four buttons in Roblox's top bar: friend requests, messages, quick privacy, beta programs. Each has its own switch.
import type { Feature, SettingId, Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { iLock, iPeople } from "../../../ui/icons";
import type { Part } from "../streamer/parts";
import { topBarButton, type TopBarButton, type TopBarOptions } from "./button.shared";
import { fact } from "./fact";
import { waiting } from "./facts";

export const feature: Feature = { on: { any: ["bar.friendsButton", "bar.messagesButton", "bar.privacy", "bar.betaPrograms"] }, pages: "*", when: "idle" };

const ENVELOPE = "M4 6h16v12H4zM4 7l8 6 8-6", FLASK = "M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3M7.5 15h9";
/** ms. A minute: the next pages of a visit share one answer, and it is still about now. */
const COUNT_AGE = 60_000;

type Count = { readonly url: string; readonly part: Part; readonly hide: SettingId };
type Def = Omit<TopBarOptions, "open" | "load"> & { readonly on: SettingId; readonly count?: Count; readonly panel?: "privacy" | "beta" };
const DEFS: readonly Def[] = [
  { on: "bar.friendsButton", id: "friends", label: "Friend requests", icon: iPeople, href: "/users/friends#!/friend-requests", count: { url: "https://friends.roblox.com/v1/user/friend-requests/count", part: "friends", hide: "hide.friendCount" } },
  { on: "bar.messagesButton", id: "messages", label: "Messages", icon: ENVELOPE, href: "/my/messages/#!/inbox", count: { url: "https://privatemessages.roblox.com/v1/messages/unread/count", part: "chat", hide: "hide.messageCount" } },
  { on: "bar.privacy", id: "privacy", label: "Quick privacy", icon: iLock, panel: "privacy" },
  { on: "bar.betaPrograms", id: "beta", label: "Beta programs", icon: FLASK, panel: "beta" },
];

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  const panels = () => import("./panels"), shown = new Map<Def, { b: TopBarButton; /** its question is on the way */ asked: boolean; n: number | null }>();
  const number = (d: Def) => {
    const s = shown.get(d), c = d.count;
    if (!s || !c) return;
    const n = ctx.get(c.hide) ? 0 : s.n;
    s.b.value(n ? n > 99 ? "99+" : String(n) : null, c.part, n ? `${n} waiting` : undefined);
    if (s.asked || ctx.get(c.hide)) return;
    s.asked = true;
    void fact(ctx, c.url, waiting, COUNT_AGE).then((got) => { if (ctx.signal.aborted || shown.get(d) !== s) return; if (got !== null) s.n = got; number(d); s.asked = false; }); // a lost answer leaves the old number
  };
  const draw = () => {
    for (const d of DEFS) {
      const s = shown.get(d), { on, count: _, panel, ...o } = d;
      if (!ctx.get(on)) { s?.b.remove(); shown.delete(d); continue; }
      if (!s) shown.set(d, { b: topBarButton(ctx, panel ? { ...o, load: panels, open: (at) => panels().then((m) => m[panel](ctx, me, at)) } : o), asked: false, n: null });
      number(d);
    }
  };
  let later = () => {};
  /** The counts of now. The last answer stands for a minute, so there is one more look when that is over. */
  const look = () => { later(); later = ctx.after(COUNT_AGE + 10_000, draw); draw(); };
  look(); ctx.url(look); ctx.back(5_000, look);
  ctx.watch(DEFS.flatMap((d) => [d.on, ...(d.count ? [d.count.hide] : [])]), draw);
};
