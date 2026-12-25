// CHANGES THE ACCOUNT, after a question: takes back a friend request you sent, and asks, accepts, declines or removes a trusted friend.
// Both stand in Roblox's profile header. Only the words on Roblox's buttons say what they are, so English only.
import { h, hides, type Feature, type Start } from "../../../core";
import { whoIs } from "../../../core/net";
import { button, enter, exit, mount } from "../../../ui";
import { badge, swap } from "../../../ui/flow.shared";
import { iCheck } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { NotDone } from "../data/outcome";
import { cancelRequest, sendTrust, trustStatus } from "./friend-actions";
import { HEADER, labelOf, nameOf, target } from "./header";
import { isCancelLabel, isHeaderLabel } from "./labels";
import { actionsFor, afterAction, confirmText, newsOf, statusLabel, type TrustAction, type TrustStatus } from "./trust-model";

export const feature: Feature = { on: { any: ["friends.cancelRequest", "friends.trusted"] }, pages: ["profile"], when: { near: HEADER } };

const CSS = `:host{display:inline-block;flex:none;vertical-align:middle;margin-inline-start:var(--rx-s2)}:host([hidden]){display:none!important}
.acts{display:flex;align-items:center;gap:var(--rx-s2);min-height:32px}.acts p{margin:0}`;
const REDRAW = 400; // ms: many frames, also on a slow computer, and still short for a button that has lost its neighbour
type Press = "cancel" | TrustAction;
/** One control while it is on the page. `signal` ends with it, and closes its question. */
type View = { host: HTMLElement; box: HTMLElement; signal: AbortSignal; buttons: Map<Press, ReturnType<typeof button>>; leave(): void };
/** `busy`: the button that runs. `locked`: nobody knows whether the last one worked, so nothing more is sent. Both outlive the view. `leaving`: until its old element is gone, no second one comes. */
type Part = { leaving: Promise<void> | null; on: "friends.cancelRequest" | "friends.trusted"; view: View | null; busy: Press | null; locked: boolean };
type Question = { title: string; body: string; confirm: string; cancel?: string; danger: boolean };

export const start: Start = async (ctx) => {
  const whose = target();
  if (!whose) return;
  const me = await whoIs(ctx), user: number = whose;
  if (!me || me === user || ctx.signal.aborted) return;

  const cancel: Part = { leaving: null, on: "friends.cancelRequest", view: null, busy: null, locked: false }, trust: Part = { leaving: null, on: "friends.trusted", view: null, busy: null, locked: false };
  let result = ""; // what became of the friend request; set, there is no second try
  let status: TrustStatus | null = null, turn = 0; // `turn` moves with everything newer than a trusted status that is still on its way
  const away = () => target() !== user, left = () => ctx.signal.aborted || away();

  // Where they stand: each directly after the element its spot gives.
  // Roblox has these buttons twice, for wide and for narrow windows, and shows one set (2026-12-24)
  const native = (is: (label: string) => boolean): Element[] => [...document.querySelectorAll(HEADER)]
    .map((head) => [...head.querySelectorAll("button,a,[role=button]")].filter((el) => is(labelOf(el)) && el.checkVisibility() && !el.closest("[role=menu]"))).find((l) => l.length) ?? [];
  const last = () => native(isHeaderLabel).at(-1) ?? [...document.querySelector(HEADER)?.children ?? []].filter((el) => !el.matches("[data-rx],[id^=rx-]")).at(-1) ?? null;
  const cancelSpot = () => native(isCancelLabel)[0] ?? (result ? last() : null);
  const trustSpot = () => { const at = last(), next = at?.nextElementSibling; return next?.matches("[data-rx=cancel-request]") ? next : at; };
  const settle = (host: HTMLElement, at: Element | null) => { if (at && at.nextElementSibling !== host) at.insertAdjacentElement("afterend", host); };

  function open(p: Part, name: string, spot: () => Element | null, hidden: boolean): View {
    const off = new AbortController(), signal = AbortSignal.any([ctx.signal, off.signal]), host = h("div", { "data-rx": name });
    host.hidden = hidden;
    const root = mount(host, { closed: true, css: CSS, signal: ctx.signal }), out = ctx.place(host, { at: spot, where: "after" });
    settle(host, spot());
    return p.view = { host, box: root.box, signal, buttons: new Map(), leave() {
      p.view = null; off.abort();
      // still on the page: the last setting went off and core animates it out itself, then ends `ctx.signal` and the mount with it
      p.leaving = out().then(() => { p.leaving = null; if (!host.isConnected) root.destroy(); sync(); });
    } };
  }
  const paint = (p: Part) => { for (const [k, b] of p.view?.buttons ?? []) b.set({ busy: p.busy === k, disabled: p.locked || p.busy !== null && p.busy !== k }); };
  const row = (...kids: (Node | null)[]) => h("div", { class: "acts" }, ...kids);

  /** From the press to the end: the question, one try, and what came of it. `ended` hears only what Roblox answered. */
  async function act<T>(p: Part, key: Press, ask: (name: string) => Question, send: () => Promise<T>, ended: (r: T, who: string) => unknown): Promise<void> {
    const v = p.view;
    if (!v || p.busy || p.locked) return;
    p.busy = key; paint(p);
    try {
      const name = await nameOf(v, user), q = ask(name);
      if (v.signal.aborted || !await confirm({ ...q, signal: v.signal })) return;
      if (left() || v.signal.aborted || !ctx.get(p.on)) return void toast({ text: `${away() ? "Another page is open now." : "This button is gone now."} Nothing was changed.`, kind: "bad", ms: 0 });
      let r: T;
      try { r = await send(); } catch (e) {
        const unclear = e instanceof NotDone && e.unclear, what = `"${q.confirm}"${hides("friends") ? "" : ` for ${name}`}`;
        p.locked ||= unclear;
        toast({ text: unclear ? `${what} may have worked, Roblox did not answer. ${away() ? "Open their profile" : "Reload the page"} to see before you do more.`
          : `${what} didn't work. ${e instanceof NotDone ? e.message : "Couldn't reach Roblox. Nothing was changed."}`, kind: "bad", ms: 0, ...(unclear && !away() ? { action: { label: "Reload the page", onPress: () => location.reload() } } : {}) });
        return;
      }
      await ended(r, hides("friends") ? "" : name);
    } finally { p.busy = null; paint(p); }
  }

  // Cancel request
  const cancelNow = () => act(cancel, "cancel",
    (name) => ({ title: "Cancel friend request?", body: `This withdraws the request you sent to ${name}. If you change your mind, just send another.`, confirm: "Cancel request", cancel: "Keep request", danger: true }),
    () => cancelRequest(ctx, me, user),
    async (r, who) => {
      const sent = r === "sent", told = sent ? "Friend request cancelled." : "They already answered your request. Nothing was cancelled.";
      result = `${told} Reload the page to see Roblox's right buttons.`;
      if (cancel.view && !left()) { cancel.view.buttons.clear(); void swap(cancel.view.box, line()); return; }
      await cancel.leaving;
      sync(); // Roblox's button went away meanwhile: the line comes anyway
      if (!cancel.view || left()) toast({ text: !who ? told : sent ? `Friend request to ${who} cancelled.` : `${who} already answered your request. Nothing was cancelled.`, kind: sent ? "good" : "info", ms: 0 });
    });
  const line = () => row(h("p", { role: "status" }, result));
  function openCancel(): void {
    const v = open(cancel, "cancel-request", cancelSpot, false);
    if (result) v.box.append(line());
    else {
      const b = button({ label: "Cancel request", size: "s", onPress: cancelNow });
      v.buttons.set("cancel", b); v.box.append(row(b.el)); paint(cancel);
    }
    void enter(v.host);
  }

  // Trusted friend
  const trustNow = (a: TrustAction) => act(trust, a, (name) => confirmText(a, name), () => { turn++; return sendTrust(ctx, me, user, a).finally(() => { turn++; }); }, async (r, who) => {
    if (r === "sent") {
      show(afterAction(a));
      toast({ text: newsOf(a, who), kind: "good", ...(left() ? { ms: 0 } : {}) });
      return;
    }
    toast({ text: `${who ? `Your status with ${who}` : "This"} changed meanwhile. Nothing was sent.`, ms: 0 });
    if (left() || !trust.view) return;
    const mine = ++turn, now = await trustStatus(trust.view, user).catch(() => undefined); // no answer: what was shown stays
    if (now !== undefined && mine === turn) show(now);
  });
  /** What stands before the buttons. */
  function sign(st: TrustStatus | null): Node | null {
    const words = statusLabel(st);
    switch (st) {
      case "Friends": return null; // its button says it all
      case "TrustedFriends": return badge(words, { tone: "good", icon: iCheck });
      case "RequestReceived": return h("p", { class: "muted" }, words); // quiet: the two buttons matter more
      default: return badge(words);
    }
  }
  function show(st: TrustStatus | null): void {
    status = st; turn++;
    const v = trust.view;
    if (!v || left()) return;
    const acts = actionsFor(st), first = v.host.hidden || v.host.inert; // inert: on its way out
    v.buttons.clear();
    if (!statusLabel(st)) { if (!first) void exit(v.host, { remove: false }); return; }
    for (const a of acts) v.buttons.set(a, button({ label: confirmText(a, "").confirm, size: "s", kind: a === "decline" || a === "remove" ? "quiet" : "normal", onPress: () => trustNow(a) }));
    const now = row(sign(st), ...Array.from(v.buttons.values(), (b) => b.el));
    paint(trust);
    if (!first) { void swap(v.box, now); return; }
    v.box.replaceChildren(now); v.host.hidden = false; void enter(v.host);
  }
  function openTrust(): void {
    status = null;
    const v = open(trust, "trusted", trustSpot, true);
    void ctx.again(async () => {
      while (!v.signal.aborted && !status) { // a known status came from an action: newer than any answer to this
        const mine = turn, now = await trustStatus(v, user);
        if (v.signal.aborted || mine !== turn) continue; // older than what happened since: look again
        return show(now);
      }
    });
  }

  let waits: (() => void) | null = null; // Pending is gone: for good, or only while Roblox redraws?
  let over = false; // both settings went off: core ends this run, and the next switching on belongs to a new one
  function sync(): void {
    if (over || left()) return;
    over = !ctx.get(cancel.on) && !ctx.get(trust.on);
    const at = cancelSpot();
    if (at) { waits?.(); waits = null; }
    if (!ctx.get(cancel.on)) cancel.view?.leave();
    else if (!cancel.view) { if (at && !cancel.leaving) openCancel(); }
    else if (!at && !result) waits ??= ctx.after(REDRAW, () => { waits = null; if (!result && !cancelSpot()) cancel.view?.leave(); });
    else if (!result || !cancel.view.host.isConnected || native(isCancelLabel).length) settle(cancel.view.host, at); // the line stays where it is without Pending
    if (!ctx.get(trust.on)) trust.view?.leave();
    else if (!trust.view) { if (!trust.leaving) openTrust(); }
    else settle(trust.view.host, trustSpot());
  }
  let due = false;
  const look = () => { if (!due) { due = true; ctx.frame(() => { due = false; }, sync); } };
  ctx.watch([cancel.on, trust.on], sync);
  ctx.on(window, "resize", look);
  ctx.each(HEADER, (head) => { // its own observer: Roblox may change only the words of a button, which `each` can't see
    const o = new MutationObserver(look);
    o.observe(head, { childList: true, subtree: true, characterData: true });
    look();
    return () => { o.disconnect(); look(); };
  });
  sync();
};
