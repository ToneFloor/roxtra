// "Appear offline" and "Appear as In Studio". CHANGES WHAT OTHERS SEE, off by default, and asks once per account before it starts.
// The worker decides (worker/presence.ts) and holds the rule for offline; the Studio status is sent from here, only while this page is visible.
// Adapted from RoValra (GPL-3.0) src/content/features/settings/index.js (heartbeat spoofer) @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Feature, Start } from "../../core";
import { send } from "../../core/messages";
import { presence as statusOf } from "../../core/lookups";
import { viewer, write } from "../../core/net";
import { presence, type PresenceSaid } from "./messages";

export const feature: Feature = { on: { any: ["presence.offline", "presence.studio"] }, pages: "*", when: "dom" };

// what Roblox's own page sends every 30 s, with Studio as the place (its script, read 2026-12-21)
const PULSE = "https://apis.roblox.com/user-heartbeats-api/pulse", EVERY = 30_000;
const WORDS = {
  offline: { title: "Appear offline?", confirm: "Appear offline", done: "You appear offline on Roblox's website now.",
    body: "Others will see you as offline: ROXTRA stops this browser from telling Roblox you are here. It can take a few minutes. In an experience you still show as playing, and the Roblox app or your phone can still show you online. Switch it off in ROXTRA's settings." },
  studio: { title: "Appear as In Studio?", confirm: "Show In Studio", done: "ROXTRA shows you as In Studio now.",
    body: "Others will see you in Roblox Studio: ROXTRA tells Roblox so every 30 seconds while a Roblox page is on your screen. Joining an experience replaces it. Switch it off in ROXTRA's settings." },
} as const;

export const start: Start = (ctx) => {
  const session = crypto.randomUUID();
  let turn = 0, stop = () => {}, asking = false;
  const pulse = async (me: number, mine: number) => {
    if (document.hidden) return;
    // while you play, here or on another device, that is what others should see; not readable: you may be playing
    const now = await statusOf(ctx, me).catch(() => null);
    if (!now || now.kind === "ingame" || document.hidden || mine !== turn) return;
    const o = await write(ctx, PULSE, { as: me, body: { clientSideTimestampEpochMs: Date.now(), locationInfo: { studioLocationInfo: { placeId: 0 } }, sessionInfo: { sessionId: session } } });
    if (o.state === "refused" && o.why !== "rate" && mine === turn) stop(); // another account, or Roblox does not want it: don't knock every 30 seconds
  };
  const ask = async (mode: PresenceSaid["mode"], me: number) => {
    asking = true;
    try {
      const { confirm } = await import("../../ui/window.shared"), { title, body, confirm: yes, done } = WORDS[mode], said = await confirm({ title, body, confirm: yes, cancel: "Not now" });
      if (ctx.signal.aborted) return;
      if (await run({ mode, as: me, yes: said }) === mode) (await import("../../ui/toast.shared")).toast({ text: done, kind: "good" });
    } catch { /* could not load: the next page asks */ } finally { asking = false; }
  };
  const run = async (said: PresenceSaid | null = null) => {
    const mine = ++turn;
    stop(); stop = () => {};
    const todo = await send(presence, { said }).catch(() => null), me = viewer();
    if (mine !== turn || ctx.signal.aborted || !me) return null;
    if (todo === "studio") { void pulse(me, mine); stop = ctx.every(EVERY, () => void pulse(me, mine)); }
    if (todo === "ask" && !asking && !document.hidden) void ask(ctx.get("presence.offline") ? "offline" : "studio", me);
    return todo;
  };
  void run();
  ctx.watch(["presence.offline", "presence.studio"], () => void run());
  // a tab in the background does not ask; and somebody else may have signed in since
  ctx.on(document, "visibilitychange", () => { if (!document.hidden && !asking) void run(); });
};
