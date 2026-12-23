// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (runner 143867-143923).
// The outfit rotator, on every Roblox page. It wears outfits on a timer, so nothing exists before you pressed Start and said yes; while it runs
// a badge with Stop is on every page; no tab open means nothing runs; and it only ever wears for the account that started it.
import { h, report, type Feature, type Start } from "../../../core";
import { freshViewer, sleep } from "../../../core/net";
import { button, mount } from "../../../ui";
import { dock } from "../../../ui/toast.shared";
import { intervalLabel, isRotationActive, nextRotationAt, rotatorDelayMs, type RotatorState } from "../look/rotate";
import { viewer } from "../net";
import { changeRotator, readRotator, watchRotator } from "./store.shared";

export const feature: Feature = { on: { all: ["avatar.tools", "avatar.rotator"] }, pages: "*", when: "idle" };

const CSS = `.rot{display:flex;align-items:center;gap:var(--rx-s3);max-width:min(400px,calc(100vw - 32px));padding:var(--rx-s1) var(--rx-s1) var(--rx-s1) var(--rx-s4);border-radius:var(--rx-pill);background:var(--rx-surface-1);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2)}
.rot span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`;
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export const start: Start = async (ctx) => {
  const uid = viewer();
  if (!uid) return;
  let leave: (() => void) | null = null, timer: (() => void) | null = null, turn = 0;
  const words = h("span", { role: "status", "data-rx": "rot-badge-text" }), host = h("div", { id: "rx-rot" }), root = mount(host, { signal: ctx.signal, closed: true, css: CSS });
  const stop = button({ label: "Stop", size: "s", kind: "danger", onPress: () => { void changeRotator(uid, () => ({ enabled: false, claim: null })).catch(() => { words.textContent = "Couldn't stop. Press again."; }); } });
  root.box.append(h("div", { class: "rot" }, words, stop.el));

  function badge(s: RotatorState): void {
    if (!isRotationActive(s)) { leave?.(); leave = null; return; }
    const next = nextRotationAt(s), text = ["Outfit rotator is on", `next ${next && next > Date.now() ? clock(next) : "soon"}`, s.lastResult === "failed" ? s.lastOutfitName ? `only part of ${s.lastOutfitName} is on` : "last outfit skipped" : s.lastOutfitName ? `now ${s.lastOutfitName}` : ""].filter(Boolean).join(" · ");
    if (words.textContent !== text) words.textContent = text;
    words.title = `Changes your avatar ${intervalLabel(s.intervalMinutes)}`;
    leave ??= dock(host, "left");
  }
  /** One timer, set from what is saved. None when nothing runs. */
  async function arm(): Promise<void> {
    const mine = ++turn;
    timer?.(); timer = null;
    const s = await readRotator(uid).catch(() => null);
    if (mine !== turn || ctx.signal.aborted || !s) return;
    badge(s);
    const wait = rotatorDelayMs(s, Date.now());
    // a hidden tab can't ask Roblox anything, so it leaves the turn to one that can; shown again, it sets its timer anew
    if (wait !== null) timer = ctx.after(wait, () => { if (!document.hidden) void rotate().catch((e: unknown) => report("rotator", e)).finally(arm); });
  }
  async function rotate(): Promise<void> {
    const [{ takeTurn }, { wearable }, { change }] = await Promise.all([import("./turn.shared"), import("../api/wearable.shared"), import("../api/avatar.shared")]);
    await takeTurn(uid!, { read: readRotator, change: changeRotator, who: () => freshViewer(ctx), sleep: (ms) => sleep(ctx, ms), now: Date.now, claim: () => crypto.randomUUID(),
      outfit: async (id) => { const o = await wearable(ctx, id); return { name: o.name, wear: async (still) => { const r = await change(ctx, uid!, () => o.look, { still: async () => !ctx.signal.aborted && await still() }); return r.state === "partly" ? "partly" : r.state === "done"; } }; } });
  }
  ctx.undo(() => { turn++; timer?.(); leave?.(); });
  watchRotator(ctx, uid, () => { void arm(); });
  ctx.on(document, "visibilitychange", () => { if (document.visibilityState === "visible") void arm(); });
  void arm();
};
