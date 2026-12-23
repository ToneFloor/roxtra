// "Appear offline" and "Appear as In Studio", in the page: the question, and the In Studio signal. The worker decides, and does the blocking.
import type { Feature, Start } from "../../core";
import { presence as statusOf } from "../../core/lookups";
import { send } from "../../core/messages";
import { viewer, write } from "../../core/net";
import { elsewhere } from "../../core/pages";
import { presence, type PresenceSaid } from "./messages";

export const feature: Feature = { on: { any: ["presence.offline", "presence.studio"] }, pages: "*", when: "dom" };

const PULSE = "https://apis.roblox.com/user-heartbeats-api/pulse", EVERY_MS = 30_000; // Roblox's own rhythm
type Mode = PresenceSaid["mode"];
const WORDS: Record<Mode, { title: string; body: string; confirm: string; done: string }> = {
  offline: { title: "Appear offline?", confirm: "Appear offline", done: "You appear offline on Roblox's website now.",
    body: "Others will see you as offline: ROXTRA stops this browser from telling Roblox you are here. It can take a few minutes. In a game you still show as playing, and the Roblox app or your phone can still show you online. Switch it off in ROXTRA's settings." },
  studio: { title: "Appear as In Studio?", confirm: "Show In Studio", done: "ROXTRA shows you as In Studio now.",
    body: "Others will see you in Roblox Studio: ROXTRA tells Roblox so every 30 seconds while a Roblox page is on your screen. Joining a game replaces it. Switch it off in ROXTRA's settings." },
};

export const start: Start = (ctx) => {
  const sessionId = crypto.randomUUID();
  let turn = 0, open: AbortController | null = null, left = false, beat: (() => void) | null = null;
  const quiet = () => { beat?.(); beat = null; };
  const mode = (): Mode | null => ctx.get("presence.offline") ? "offline" : ctx.get("presence.studio") ? "studio" : null;

  /** What now? With `said`: what the user just answered. A newer call makes everything of an older one void. */
  async function ask(said: PresenceSaid | null): Promise<void> {
    const mine = ++turn, me = viewer(), live = () => mine === turn && !ctx.signal.aborted;
    quiet();
    if (!mode()) return;
    const todo = await send(presence, { said }).catch(() => undefined);
    if (!me || !live()) return; // signed out: only the worker looks, and takes its rule away
    if (todo !== "ask" && todo !== undefined) open?.abort(); // answered in another tab: the question that still stands here goes. No word from the worker (undefined) doesn't end it
    const note = said?.yes ? todo === said.mode ? { text: WORDS[said.mode].done, kind: "good" as const } : { text: "Couldn't turn it on. Others may still see you online.", kind: "bad" as const }
      : todo && todo !== "ask" && (said || open) ? { text: `${WORDS[todo].title.replace("?", "")} is already on: you said yes in another tab. Switch it off in ROXTRA's settings.` } : null; // after a "Not now", or when the question goes before it was pressed: without a word they would think it is off
    if (note) void import("../../ui/toast.shared").then((m) => m.toast(note)).catch(() => {});
    if (todo === "studio" && !document.hidden) { // a hidden page starts when the user comes to it
      const pulse = async () => {
        const now = await statusOf(ctx, me).catch(() => null);
        if (!now || now.kind === "ingame" || document.hidden || !live()) return; // not known: they may be playing, and that is what others should see
        const sent = await write(ctx, PULSE, { as: me, body: { clientSideTimestampEpochMs: Date.now(), locationInfo: { studioLocationInfo: { placeId: 0 } }, sessionInfo: { sessionId } } });
        if (live() && sent.state === "refused" && sent.why !== "rate") quiet();
      };
      const go = () => { void pulse().catch(() => {}); };
      beat = ctx.every(EVERY_MS, go);
      go();
    } else if (todo === "ask" && said?.mode !== mode()) await question(me); // the same question twice in a row would only nag
  }
  async function question(as: number): Promise<void> {
    const about = mode();
    if (!about || open || document.hidden) return;
    open = new AbortController(); const signal = AbortSignal.any([ctx.signal, open.signal]);
    let yes: boolean;
    try {
      const { confirm } = await import("../../ui/window.shared"), { title, body, confirm: label } = WORDS[about];
      if (document.hidden || signal.aborted) return;
      left = false;
      yes = await confirm({ title, body, confirm: label, cancel: "Not now", signal });
    } catch { return; } finally { open = null; }
    if (!signal.aborted && !left) await ask({ mode: about, as, yes });
  }

  const look = () => { void ask(null); };
  ctx.watch(["presence.offline", "presence.studio"], look);
  // both off ends this feature: the worker looks once more and takes its rule away, should it have missed the save
  ctx.undo(() => { if (!mode()) void send(presence, { said: null }).catch(() => {}); });
  ctx.back(5_000, () => { if (!beat) look(); }); // the In Studio signal keeps its rhythm: one more now could go by what was known of you before the game you come from
  // a question closes on this, which is no answer. Listened to from the start: the dialog's own listener must come after it
  ctx.on(navigation, "currententrychange", (e) => { left ||= elsewhere(e as NavigationCurrentEntryChangeEvent); });
  look();
};
