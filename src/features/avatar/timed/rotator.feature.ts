// The outfit rotator's runner, on every page. While a rotation is on, a badge says so and stops it; when a change is due, this tab tries to take the turn.
import { h, report, type Ctx, type Feature, type Start } from "../../../core";
import { clock } from "../../../core/format";
import { freshViewer, sleep } from "../../../core/net";
import { button, mount } from "../../../ui";
import { dock } from "../../../ui/toast.shared";
import { intervalLabel, isRotating, isRotationActive, lastTurn, nextRotationAt, rotatorDelayMs, type RotatorState } from "../look/rotate";
import { viewer } from "../net";
import { changeRotator, readRotator, watchRotator } from "./store.shared";
import type { TurnTools } from "./turn.shared";

export const feature: Feature = { on: { all: ["avatar.tools", "avatar.rotator"] }, pages: "*", when: "idle" };

const CSS = `.rot{display:flex;align-items:center;gap:var(--rx-s2);box-sizing:border-box;max-width:min(480px,100%);padding:var(--rx-s1) var(--rx-s1) var(--rx-s1) var(--rx-s3);border:1px solid var(--rx-line);border-radius:var(--rx-r3);background:var(--rx-surface-2);color:var(--rx-text);box-shadow:var(--rx-shadow-1)}
.rot>span{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rot>:last-child{flex:none}`;

/** What the badge says while a rotation is on. */
function badgeLine(s: RotatorState, now: number): string {
  const at = nextRotationAt(s) ?? 0, how = lastTurn(s);
  return `Outfit rotator running · next change ${at > now ? clock(at) : "soon"}${how && ` · ${how}`}`;
}

/** One turn in this tab. Its code comes first: a file that doesn't load must not cost a claim. */
async function runTurn(ctx: Ctx, uid: number): Promise<void> {
  const turn = import("./turn.shared"), avatar = import("../api/avatar.shared"), outfits = import("../api/wearable.shared");
  await Promise.all([turn, avatar, outfits]);
  const { signal } = ctx, { change } = await avatar, { wearable } = await outfits, { takeTurn } = await turn;
  signal.throwIfAborted();

  const outfit: TurnTools["outfit"] = async (id) => {
    const found = await wearable(ctx, id);
    return {
      name: found.name,
      async wear(still) {
        try {
          const r = await change(ctx, uid, () => found.look, { still: async () => (signal.aborted ? false : still()) });
          if (r.state === "done") return true;
          if (r.state === "partly" && !r.unseen) return r.state; // unseen: it may be all of it, so it counts as a lost answer
        } catch (e) { signal.throwIfAborted(); throw e; }
        signal.throwIfAborted(); // switched off is not a lost answer
        return false;
      },
    };
  };
  await takeTurn(uid, {
    outfit, read: readRotator, change: changeRotator,
    now: () => Date.now(), claim: () => crypto.randomUUID(),
    sleep: (ms) => sleep(ctx, ms), who: () => freshViewer(ctx),
  });
}

export const start: Start = async (ctx) => {
  const uid = viewer();
  if (!uid) return;
  let s: RotatorState | null = null, badge: { text: HTMLElement; leave(): void } | null = null, cancel = () => {}, asked = 0, busy = false;

  /** A new one each time: the old one may still be fading out. */
  function show(): NonNullable<typeof badge> {
    const host = h("div", { id: "rx-rot" }), text = h("span", { role: "status", "data-rx": "rot-badge-text" });
    const stop = button({ label: "Stop", size: "s", onPress: () => { void halt(); } });
    const halt = async () => {
      cancel(); // they said stop: this tab starts nothing more, also when it can't be saved
      stop.set({ busy: true });
      try { const now = await changeRotator(uid, () => ({ enabled: false, claim: null })); asked++; take(now); }
      catch { write(chrome.runtime?.id ? "Couldn't stop the outfit rotator. Press Stop again." : "ROXTRA was updated. Reload this page to stop the outfit rotator."); }
      stop.set({ busy: false });
    };
    mount(host, { closed: true, css: CSS, signal: ctx.signal }).box.append(h("div", { class: "rot" }, text, stop.el));
    return { text, leave: dock(host, "left") };
  }
  /** Only what is new, or it is read out again. */
  const write = (t: string) => { if (badge && badge.text.textContent !== t) badge.text.textContent = t; };
  function draw(): void {
    if (!s) { badge?.leave(); badge = null; return; }
    badge ??= show();
    const now = Date.now();
    if (badge.text.textContent && isRotating(s, now)) return; // how it went comes in a moment
    badge.text.title = intervalLabel(s.intervalMinutes);
    write(badgeLine(s, now));
  }
  function take(now: RotatorState | null): void {
    if (ctx.signal.aborted) return;
    s = now && now.userId === uid && isRotationActive(now) ? now : null;
    cancel();
    draw();
    const ms = s && rotatorDelayMs(s, Date.now());
    if (ms !== null) cancel = ctx.after(ms, () => { void turn(); });
  }
  async function load(): Promise<void> {
    const mine = ++asked, now = await readRotator(uid).catch(() => null); // can't be read: nothing until the next occasion
    if (mine === asked) take(now);
  }
  async function turn(): Promise<void> {
    if (busy || document.hidden) return; // out of sight it can't ask Roblox anything, and would hold up the others
    busy = true;
    draw();
    try { await runTurn(ctx, uid!); }
    catch (e) { if (!ctx.signal.aborted) report("rotator", e); }
    busy = false;
    if (!ctx.signal.aborted) await load();
  }

  ctx.undo(() => { cancel(); badge?.leave(); });
  watchRotator(ctx, uid, (now) => { asked++; take(now); });
  ctx.on(document, "visibilitychange", () => { if (!document.hidden) void load(); });
  await load();
};
