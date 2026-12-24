// The balance in the top bar with the digits the user chose, where Roblox shortens it ("12K+"). Ours stands right after Roblox's number, which is
// hidden only while ours is there. On every page: nothing from the kit in here.
import { h, hides, type Ctx } from "../../../core";
import { grouped } from "../../../core/whole";
import { statusOf, viewer, whoIs } from "../net";
import { balance } from "../transactions/api";
import { fits, formatBalance, isPrecision, needsExact, parseNavText, type Precision } from "./digits";

const ID = "rx-navbal", MARK = "data-rx-navbal", MINUTE = 60_000, KEPT = "roxtra.navbal.";
const CSS = `#nav-robux-amount[${MARK}]:has(+ #${ID}){display:none!important}#${ID}{font-variant-numeric:tabular-nums}`;
/** `n` null: Roblox said a clear no. `text`: what the bar said when we asked; undefined when it comes from the tab's storage. */
type Known = { uid: number; n: number | null; t: number; text?: string | null };

const key = (uid: number) => KEPT + uid;
/** Roblox's scripts can write here too: whole, from the last minute, and `holds` still compares it with the bar. */
function kept(uid: number): Known | null {
  try {
    const { n, t } = JSON.parse(sessionStorage.getItem(key(uid)) ?? "null") as { n: unknown; t: unknown };
    return Number.isSafeInteger(n) && (n as number) >= 0 && typeof t === "number" && recent(t) ? { uid, n: n as number, t } : null;
  } catch { return null; }
}
/** At once: the page may be left before anything else runs. Where it doesn't say who is signed in, everybody's go: that costs one request at most. */
function forget(whose?: number): void {
  try {
    const uid = whose ?? viewer();
    for (const k of uid ? [key(uid)] : Object.keys(sessionStorage)) if (k.startsWith(KEPT)) sessionStorage.removeItem(k);
  } catch { /* blocked: nothing is kept there */ }
}
const recent = (t: number) => { const age = Date.now() - t; return age >= 0 && age < MINUTE; };
/** Goes with what the bar says. A fresh answer does even when Roblox's text lags behind. */
const holds = (k: Known | null, text: string | null): k is Known => !!k && (k.text === text || (k.n !== null && fits(k.n, text)));

export function barBalance(ctx: Ctx): void {
  const ours = h("span", { id: ID, role: "img" }); // a role that may carry a name: the whole number is read out
  let own: HTMLElement | null = null, text: string | null = null, known: Known | null = null, turn = 0, outs = 0, last = 0, asking = new AbortController(), running: { uid: number; answer: Promise<number> } | null = null, gone: Promise<unknown> = Promise.resolve();
  /** Its answer may be from before the change. The core lets go of it a moment later: asked before that, it would hand out the same one. */
  const drop = () => { asking.abort(); asking = new AbortController(); if (running) gone = running.answer.catch(() => {}); running = null; };
  /** One request, however many looks wait for it: the core shares none on pages that don't say who is signed in. */
  const ask = (uid: number): Promise<number> => {
    if (running?.uid === uid) return running.answer;
    const { signal } = asking;
    const mine = running = { uid, answer: gone.then(() => balance({ signal }, uid, 0)).finally(() => { if (running === mine) running = null; }) };
    return mine.answer;
  };

  /** A balance that Roblox's text once spoke against is old for good. Lagging behind counts only until the text moves on; a text we can't read says nothing. */
  const judge = () => {
    if (!known || known.n === null || known.text === text || !parseNavText(text)) return;
    if (fits(known.n, text)) known.text = undefined; else { forget(known.uid); known = null; }
  };

  const clear = () => { ours.remove(); own?.removeAttribute(MARK); };
  const calm = () => Date.now() - last > 2000;
  const show = (el: HTMLElement, n: number, p: Precision) => {
    if (outs > 50 && !calm()) return clear(); // somebody throws it out again and again: stop fighting
    ours.className = el.className;
    ours.textContent = formatBalance(n, p);
    ours.setAttribute("aria-label", `${grouped(n)} Robux`);
    if (el.nextElementSibling !== ours) el.after(ours);
    el.setAttribute(MARK, "");
    changes.observe(el.parentElement!, { childList: true });
  };
  // Our own writing changes neither of the two
  const changes = new MutationObserver(() => { if (own && (own.textContent !== text || (own.hasAttribute(MARK) && own.nextElementSibling !== ours))) look(); });

  function look(): void {
    const el = own, mine = ++turn, set = ctx.get("ui.robuxPrecision"), p = isPrecision(set) ? set : "default";
    if (!el) return;
    if (el.textContent !== text) { text = el.textContent; drop(); const uid = viewer(); if (uid) known ??= kept(uid); judge(); }
    if (hides("robux") || !needsExact(text, p)) return clear();
    // The mark without ours beside it: somebody else took ours out. We always take both away
    if (el.hasAttribute(MARK) && el.nextElementSibling !== ours) { outs = calm() ? 1 : outs + 1; last = Date.now(); }
    if (!holds(known, text) || el.nextElementSibling !== ours) clear();
    void ctx.again(async () => {
      if (mine !== turn) return; // a newer look goes on
      const uid = viewer() ?? await whoIs(ctx);
      if (mine !== turn) return;
      if (!uid) return clear();
      if (known?.uid !== uid) { clear(); known = kept(uid); judge(); }
      if (!holds(known, text) || !recent(known.t)) {
        const { signal } = asking, said = text;
        try {
          const n = await ask(uid);
          if (signal.aborted) return;
          if (!Number.isSafeInteger(n)) throw new Error("No whole balance");
          if ((viewer() ?? uid) !== uid) { if (mine === turn) clear(); return; }
          known = { uid, n, t: Date.now(), text: said };
          try { sessionStorage.setItem(key(uid), JSON.stringify({ n, t: known.t })); } catch { /* full or blocked: asked again after a reload */ }
        } catch (e) {
          const s = statusOf(e);
          if (s >= 400 && s < 500 && s !== 429 && !signal.aborted) known = { uid, n: null, t: Date.now(), text: said };
          if (mine === turn) clear();
          throw e;
        }
        if (mine !== turn) return;
      }
      if (known.n === null || hides("robux")) clear(); else show(el, known.n, p);
    });
  }

  ctx.style(CSS);
  ctx.signal.addEventListener("abort", () => asking.abort());
  ctx.watch(["ui.robuxPrecision", "streamer.preset", "streamer.p.robux"], look);
  ctx.on(window, "navigation-update-user-currency", () => { known = null; forget(); drop(); look(); });
  ctx.back(10_000, look); // long enough that switching windows quickly does nothing
  ctx.each<HTMLElement>("#nav-robux-amount", (el) => {
    clear(); own = el; outs = 0;
    changes.observe(el, { childList: true, characterData: true, subtree: true });
    look();
    return () => { el.removeAttribute(MARK); if (own === el) { turn++; changes.disconnect(); clear(); own = null; } };
  });
}
