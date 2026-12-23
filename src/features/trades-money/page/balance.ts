// The top bar's Robux with more digits, when Roblox rounds it. Our number stands right after Roblox's own, which is only hidden, never
// changed. Asked at most once a minute (a lost answer: again after 15 s), and only when the text no longer fits what we know. No kit here:
// top.feature.ts loads this on every page.
// Idea from RoGold (CREDITS.md).
import { h, hides, type Ctx } from "../../../core";
import { grouped } from "../../../core/whole";
import { viewer, whoIs } from "../net";
import { balance } from "../transactions/api";
import { fits, formatBalance, isPrecision, needsExact } from "./digits";

type Known = { n: number; t: number };
const MINUTE = 60_000, key = (uid: number) => `roxtra.navbal.${uid}`;
/** Roblox's scripts can write here too: it is only shown, and only when it fits what Roblox itself shows. */
function known(uid: number): Known | null {
  try { const v = JSON.parse(sessionStorage.getItem(key(uid)) ?? "null") as Known | null; return v && Number.isSafeInteger(v.n) && v.n >= 0 && Date.now() - v.t < MINUTE && Date.now() >= v.t ? v : null; } catch { return null; }
}

export function barBalance(ctx: Ctx): void {
  ctx.style(`#nav-robux-amount[data-rx-navbal]{display:none!important}#rx-navbal{font-variant-numeric:tabular-nums}`);
  const live = new Set<() => void>(), all = () => live.forEach((f) => f());
  ctx.watch(["ui.robuxPrecision", "streamer.preset", "streamer.p.robux"], all);
  ctx.on(document, "visibilitychange", () => { if (!document.hidden) all(); });
  ctx.each<HTMLElement>("#nav-robux-amount", (own) => {
    const span = h("span", { id: "rx-navbal" }), life = new AbortController();
    let turn = 0, asked = { text: "", at: 0, n: 0 };
    const off = () => { if (own.hasAttribute("data-rx-navbal")) own.removeAttribute("data-rx-navbal"); span.remove(); };
    const sync = async (mine: number): Promise<void> => {
      if (mine !== turn) return; // looked again since: that one goes on asking
      const text = own.textContent?.trim() ?? "", set = ctx.get("ui.robuxPrecision"), p = isPrecision(set) ? set : "default";
      if (hides("robux") || !needsExact(text, p)) return off();
      const uid = viewer() ?? await whoIs({ signal: life.signal });
      if (!uid || mine !== turn) { if (!uid) off(); return; }
      const kept = known(uid);
      let n = kept && fits(kept.n, text) ? kept.n : asked.text === text && Date.now() - asked.at < MINUTE ? asked.n : null;
      if (n === null) {
        n = await balance({ signal: life.signal }, uid, 0);
        try { sessionStorage.setItem(key(uid), JSON.stringify({ n, t: Date.now() })); } catch { /* full or blocked */ }
        if (mine !== turn) return;
        asked = { text, at: Date.now(), n };
      }
      if (hides("robux") || (viewer() ?? uid) !== uid || !own.isConnected) return off();
      span.className = own.className; // Roblox's own text style
      span.textContent = formatBalance(n, p, navigator.language || undefined);
      span.setAttribute("aria-label", `${grouped(n)} Robux`);
      if (span.previousElementSibling !== own) own.after(span);
      own.setAttribute("data-rx-navbal", "");
    };
    const go = () => { const mine = ++turn; void ctx.again(() => sync(mine).catch((e: unknown) => { if (mine !== turn) return; off(); throw e; })); }; // no answer: Roblox's own number stays until the next try
    const seen = new MutationObserver(go);
    seen.observe(own, { childList: true, characterData: true, subtree: true });
    live.add(go); go();
    // something was paid here: the short text can stay the same ("12K+") while the number is another one
    const paid = () => { asked = { text: "", at: 0, n: 0 }; const uid = viewer(); if (uid) try { sessionStorage.removeItem(key(uid)); } catch { /* blocked */ } go(); };
    addEventListener("navigation-update-user-currency", paid, { signal: life.signal });
    return () => { live.delete(go); turn++; life.abort(); seen.disconnect(); off(); };
  });
}
