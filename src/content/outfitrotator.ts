// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (runner 143867-143923: one timer per tab, 20 s floor + 5 s jitter, re-armed after each run, on storage change and when the tab becomes visible; claim flow 201437-201516: claim, wait 1.5 s, re-read, only the tab that still holds the claim wears).
// Outfit rotator RUNNER, on every roblox.com page. STATE-CHANGING (it wears outfits on a timer), so:
//  - nothing exists until the "Outfit rotator" setting is on AND you pressed Start + confirmed in Avatar Studio (state.enabled, saved in chrome.storage.local);
//  - while it runs, a badge with a Stop button is on every Roblox page;
//  - the only timer is one setTimeout armed from the saved state; closing the last Roblox tab ends it (nothing runs in the background),
//    and a stopped / never-started rotator has no timer at all;
//  - it never wears for a different logged-in user than the one who pressed Start.
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { closeAnimated, h, injectStyle } from "../shared/dom";
import { dock } from "../shared/dock";
import { freshViewerId, viewerId } from "../shared/session";
import { planOutfit, wearPlanned } from "../shared/avatarwear";
import { readRotator, updateRotator, watchRotator } from "../shared/avatarstore";
import { ROTATOR_CLAIM_WAIT_MS, intervalLabel, isRotationActive, isRotationDue, nextRotationAt, pickNextOutfitId, rotatorAccountCheck, rotatorDelayMs, type RotatorState } from "../shared/avatareditor";

const CSS = `
#rx-rot{z-index:10001!important;display:flex;gap:10px;align-items:center;max-width:min(370px,calc(100vw - 32px));padding:7px 8px 7px 14px;border-radius:var(--rx-pill);background:var(--rx-surface-0);color:var(--rx-text);border:1px solid var(--rx-pos);box-shadow:var(--rx-shadow-2);font:600 12px var(--rx-font);animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-rot .rx-dot{width:9px;height:9px;border-radius:50%;background:var(--rx-pos);flex:none}
#rx-rot .rx-txt{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-rot .rx-txt b{color:var(--rx-text-strong)}
#rx-rot button{cursor:pointer;border:0;border-radius:var(--rx-pill);padding:5px 12px;font:700 12px var(--rx-font);background:var(--rx-neg);color:var(--rx-on-neg);flex:none}
#rx-rot[data-last=failed]{border-color:var(--rx-warn)}
`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
let allowed = false; // both settings on
let timer = 0, gen = 0;
let badge: HTMLElement | null = null;
let owner = 0; // the account whose state armed the timer: every read and write of a run is pinned to it (avatarstore forUser)

function paint(s: RotatorState | null) {
  if (!allowed || !s || !isRotationActive(s)) { closeAnimated(badge, { remove: true }); badge = null; return; }
  const next = nextRotationAt(s);
  const text = h("span", { class: "rx-txt", "data-rx": "rot-badge-text", title: `Changes your avatar ${intervalLabel(s.intervalMinutes)}` }, h("b", null, "Outfit rotator running"), ` · next ${next ? clock(next) : "soon"}`,
    s.lastResult === "failed" ? " · last outfit skipped" : s.lastOutfitName ? ` · last: ${s.lastOutfitName}` : "");
  if (!badge) {
    injectStyle("roxtra-outfitrotator", CSS);
    badge = h("div", { id: "rx-rot", role: "status", "aria-live": "polite", "data-rx": "rot-badge" }, h("span", { class: "rx-dot" }), text,
      h("button", { type: "button", "data-rx": "rot-badge-stop", title: "Stop changing my avatar", onclick: () => { updateRotator({ enabled: false, claim: null }, owner || undefined).catch(() => undefined); } }, "Stop"));
    dock(badge, "left"); // bottom left, clear of the chat, the left menu and other ROXTRA cards
  } else badge.querySelector(".rx-txt")!.replaceWith(text);
  badge.dataset.last = s.lastResult ?? "";
}

/** One rotation, if due. Two tabs can both wake: the claim written before the 1.5 s wait decides which one wears. */
async function rotateIfDue(uid: number): Promise<boolean> {
  const first = await readRotator(uid);
  // Logged out: wait. A DIFFERENT account must not return here: it goes on to the fresh check below, which switches the
  // rotator off (an early `!== userId` return left it enabled forever, armed on every page, never stopping).
  if (!allowed || !isRotationDue(first, Date.now()) || (await viewerId()) === null) return false;
  const run = async (): Promise<boolean> => {
    const cur = await readRotator(uid);
    const t = Date.now();
    if (!isRotationDue(cur, t)) return false;
    const claim = crypto.randomUUID();
    await updateRotator({ lastRotatedAt: t, claim }, uid);
    await sleep(ROTATOR_CLAIM_WAIT_MS);
    const mine = await readRotator(uid);
    if (mine.claim !== claim) return false; // another tab won, or Stop wiped it
    const next = isRotationActive(mine) ? pickNextOutfitId(mine) : null;
    const release = (restore: boolean) => updateRotator((o) => (o.claim === claim ? { claim: null, ...(restore ? { lastRotatedAt: cur.lastRotatedAt } : {}) } : {}), uid);
    // the account may have been switched since this tab loaded: ask Roblox now. A different account = stop for good, never wear for it
    const who = next === null || !allowed ? "wait" : rotatorAccountCheck(mine.userId, await freshViewerId());
    if (who === "stop") { await updateRotator({ enabled: false, claim: null }, uid); return false; }
    if (next === null || !allowed || who !== "go") { await release(true); return false; }
    let ok = false, name: string | null = null;
    try {
      const plan = await planOutfit(next); // reads only
      name = plan.name;
      const latest = await readRotator(uid);
      if (!allowed || latest.claim !== claim || !isRotationActive(latest) || pickNextOutfitId(latest) !== next) {
        await release(true); return false;
      }
      ok = (await wearPlanned(plan)).ok;
    } catch { ok = false; }
    await updateRotator((o) => o.claim === claim ? { lastOutfitId: next, lastOutfitName: ok ? name : null, lastResult: ok ? "worn" : "failed", claim: null } : {}, uid);
    return ok;
  };
  return typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request("roxtra-outfit-rotator", { ifAvailable: true }, (l) => (l ? run() : false)) : run();
}

/** (Re)arm the single timer from the saved state. No timer at all unless a rotation is running. */
async function arm() {
  const my = ++gen;
  clearTimeout(timer); timer = 0;
  const s = allowed ? await readRotator().catch(() => null) : null;
  if (my !== gen) return; // a newer arm() took over while we were reading
  paint(s);
  const d = s ? rotatorDelayMs(s, Date.now()) : null;
  if (d === null || !s) return;
  const armedFor = owner = s.userId;
  timer = window.setTimeout(() => { timer = 0; rotateIfDue(armedFor).catch(() => undefined).finally(arm); }, d);
}

loadSettings().then((s) => {
  const on = (x: Record<string, unknown>) => !!x["avatar.tools"] && !!x["avatar.rotator"];
  allowed = on(s);
  watchSettings((n) => { const was = allowed; allowed = on(n); if (was !== allowed) arm(); });
  // the saved state is the only trigger: Start / Stop / a rotation in another tab
  watchRotator(() => { arm(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") arm(); });
  if (allowed) arm();
});
