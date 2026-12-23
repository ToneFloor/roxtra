// CHANGES THE ACCOUNT, both off by default: "Cancel request" beside Roblox's Pending button, and the trusted friend button.
// The feature runs while one of the two is on, so each part follows its own setting while it runs.
// Each waits for a confirm window that names the person as Roblox knows them, then asks Roblox for the live status once more (friend-actions.ts).
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-276.js:12968 + 13420-13475 + 13640-13690 + 15190-15260
import { h, hides, type Feature, type Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { button, enter, exit, mount, type ButtonOptions } from "../../../ui";
import { badge, swap } from "../../../ui/flow.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { NotDone } from "../data/outcome";
import { cancelRequest, sendTrust, trustStatus } from "./friend-actions";
import { HEADER, labelOf, nameOf, target } from "./header";
import { isCancelLabel, isHeaderLabel } from "./labels";
import { actionsFor, afterAction, confirmText, doneText, statusLabel, type TrustAction, type TrustStatus } from "./trust-model";

export const feature: Feature = { on: { any: ["friends.cancelRequest", "friends.trusted"] }, pages: ["profile"], when: { near: HEADER } };

const NATIVE = "button,a,[role=button]", STYLE = "display:inline-flex;vertical-align:middle;margin:0 8px";
const SHORT: Readonly<Record<TrustAction, string>> = { add: "Add trusted friend", accept: "Accept trusted friend", decline: "Decline", remove: "Remove trusted" };

export const start: Start = async (ctx) => {
  const user = target(), me = user && await whoIs(ctx);
  if (!user || !me || me === user || ctx.signal.aborted) return;
  const natives = (head: Element) => [...head.querySelectorAll<HTMLElement>(NATIVE)];
  /** A message that comes when another page is open already says whose profile it was. */
  const about = (name: string, text: string) => ctx.signal.aborted && !hides("friends") ? `${name}: ${text}` : text;
  const failed = (e: unknown, name: string) => toast({ text: about(name, e instanceof NotDone ? (e.unclear ? `This may have worked, Roblox did not answer. ${ctx.signal.aborted ? "Open their profile" : "Reload the page"} to see.` : e.message) : "Couldn't reach Roblox. Nothing was changed."), kind: "bad", ms: 0 });
  const small = (o: ButtonOptions) => button({ size: "m", ...o });
  const make = (name: string, css: string) => { const host = h("span", { "data-rx": name, style: STYLE }); return { host, root: mount(host, { signal: ctx.signal, closed: true, css }) }; };

  // ── cancel a request you sent ──
  {
    const on = () => ctx.get("friends.cancelRequest");
    let done = false;
    const { host, root } = make("cancel-request", "p{display:flex;align-items:center;min-height:36px;margin:0}"), box = h("div");
    const b = small({ label: "Cancel request", onPress: () => ask() });
    box.append(h("div", null, b.el)); root.box.append(box);
    const ask = async () => {
      if (done) return;
      b.set({ busy: true });
      const name = await nameOf(ctx, user);
      const yes = !ctx.signal.aborted && await confirm({ title: "Cancel your friend request?", confirm: "Cancel request", cancel: "Keep it", danger: true, signal: ctx.signal, body: h("p", null, "Your request to ", h("b", null, name), " is taken back. You can send a new one later.") });
      if (!yes || ctx.signal.aborted || !on() || target() !== user) return b.set({ busy: false });
      try {
        const r = await cancelRequest(ctx, me, user);
        done = true;
        const sent = r === "sent";
        if (ctx.signal.aborted) toast({ text: about(name, sent ? "Friend request canceled." : "Your friend request was already answered."), ms: 0 });
        else void swap(box, h("p", { class: "muted", role: "status" }, sent ? "Request canceled. Reload to see Add friend." : "They already answered. Reload the page."));
      } catch (e) { failed(e, name); b.set({ busy: false, disabled: e instanceof NotDone && e.unclear }); } // unclear: a second press could hit a friend who just accepted
    };
    const look = () => {
      if (!on()) return;
      const head = document.querySelector(HEADER), at = head && natives(head).find((n) => isCancelLabel(labelOf(n)));
      if (!at) { if (!done) host.remove(); return; }
      if (at.nextElementSibling === host) return;
      const first = !host.isConnected;
      at.after(host);
      if (first) void enter(host, { from: "fade" });
    };
    // Roblox draws its buttons again after a press, and changes only the words of one
    ctx.each(`:is(${HEADER}) :is(${NATIVE})`, () => { look(); return look; }, { attrs: ["class", "disabled"] });
    ctx.watch(["friends.cancelRequest"], () => {
      if (!on()) return void exit(host, { to: "fade" });
      const leaving = host.isConnected;
      look();
      if (leaving && host.isConnected) void enter(host, { from: "fade" });
    });
    ctx.undo(() => host.remove());
  }

  // ── trusted friend ──
  {
    const on = () => ctx.get("friends.trusted");
    let st: TrustStatus | null = null, busy: TrustAction | null = null, unsure = false, turn = 0;
    const { host, root } = make("trusted", ".t{display:flex;flex-wrap:wrap;align-items:center;gap:8px}"), box = h("div");
    root.box.append(box);
    const draw = () => {
      if (!st) return;
      const row = h("div", { class: "t" }, st === "TrustedFriends" ? badge(statusLabel(st), { tone: "good" }) : st === "RequestSent" ? small({ label: statusLabel(st), disabled: true }).el : st === "RequestReceived" ? h("span", { class: "muted" }, statusLabel(st)) : null,
        actionsFor(st).map((a) => { const b = small({ label: SHORT[a], kind: a === "remove" ? "quiet" : "normal", busy: busy === a, disabled: unsure || (!!busy && busy !== a), onPress: () => act(a, b) }); return b.el; }));
      host.hidden = !row.childElementCount;
      if (box.childElementCount) void swap(box, row); else box.append(h("div", null, row));
    };
    const act = async (a: TrustAction, b: ReturnType<typeof small>) => {
      if (busy || unsure) return;
      busy = a; b.set({ busy: true });
      const name = await nameOf(ctx, user), c = confirmText(a, name); // a question always says who, also in streamer mode
      const yes = !ctx.signal.aborted && await confirm({ title: c.title, body: h("p", null, c.body), confirm: c.confirm, danger: c.danger, signal: ctx.signal });
      if (!yes || ctx.signal.aborted || !on() || target() !== user) { busy = null; b.set({ busy: false }); if (!ctx.signal.aborted && on() && !b.el.isConnected) draw(); return; } // drawn anew while the question stood
      draw();
      try {
        const r = await sendTrust(ctx, me, user, a);
        if (r === "sent") { st = afterAction(a); toast({ text: hides("friends") ? "Done" : doneText(a, name), kind: "good" }); }
        else { st = await trustStatus(ctx, user).catch(() => null) ?? st; toast({ text: about(name, "That changed meanwhile. Nothing was sent."), kind: "bad" }); }
      } catch (e) { unsure = e instanceof NotDone && e.unclear; failed(e, name); }
      busy = null;
      if (!ctx.signal.aborted) draw();
    };
    const put = () => {
      if (!st || !on()) return;
      const head = document.querySelector(HEADER), last = head && natives(head).filter((n) => isHeaderLabel(labelOf(n))).at(-1);
      if (!head) return;
      const cancel = last?.nextElementSibling?.matches('[data-rx="cancel-request"]') ? last.nextElementSibling : last;
      if (cancel ? cancel.nextElementSibling === host : host.parentElement === head) return;
      if (cancel) cancel.after(host); else head.append(host);
    };
    /** Roblox is asked only while the setting is on. A clear no, or an odd answer: nothing is shown. */
    const show = () => {
      const mine = ++turn;
      return ctx.again(async () => {
        const now = mine === turn && await trustStatus(ctx, user);
        if (mine !== turn || !now || ctx.signal.aborted) return;
        if (!busy) st = now;
        draw(); put();
        if (!host.hidden) void enter(host, { from: "fade" });
      });
    };
    ctx.each(`:is(${HEADER}) :is(${NATIVE})`, () => { put(); return put; }, { attrs: ["class", "disabled"] });
    ctx.watch(["friends.trusted"], () => { if (on()) void show(); else { turn++; void exit(host, { to: "fade" }); } });
    if (on()) void show();
    ctx.undo(() => host.remove());
  }
};
