// The menu behind the arrow: which server to join, and what is happening right now.
import { h, type Ctx } from "../../../core";
import { button, type Floating, oops } from "../../../ui";
import { swap } from "../../../ui/flow.shared";
import { textField } from "../../../ui/forms.shared";
import { openPopover } from "../../../ui/float.shared";
import { parseCount } from "./model.shared";
import type { Quick } from "./plan";
import { quickJoin, shout, type ServerStore } from "./store.shared";

const N_KEY = "rx.servers.n";
let n = 0, open: Floating | null = null, since = 0;

/** Open it under `anchor`, or close it. */
export function toggle(ctx: Ctx, store: ServerStore, anchor: HTMLElement): void {
  if (!n) { n = 3; try { n = Math.min(99, Math.max(1, parseCount(localStorage.getItem(N_KEY)) ?? 3)); } catch { /* page storage is blocked: 3 */ } }
  if (open) { if (performance.now() - since > 300) open.close(); return; } // a double click opens it
  since = performance.now();
  const line = h("div", { class: "muted small rx-qmsg", role: "status", style: { minHeight: "16px", padding: "8px 12px 2px" } });
  let words = "";
  const say = (text: string) => { if (text === words) return; const count = /\d+ seconds?\.$/; if (count.test(text) && count.test(words)) line.textContent = text; else void swap(line, text, { from: "fade" }); words = text; };
  const go = (what: Quick, press: MouseEvent | "kit") => { quickJoin(ctx, store, what, n, press, (text, now) => { if (open === mine) say(text); else if (now === "fails") shout(text); }).then((ok) => { if (ok) mine.close(); }, (e: unknown) => { say(""); oops(e); }); };
  const row = (id: string, label: string, what: Quick) => {
    const b = button({ label, kind: "quiet", wide: true, onPress: (e) => go(what, e) });
    b.el.id = id; b.el.style.justifyContent = "flex-start"; b.el.style.padding = "0 12px";
    return b;
  };
  const rows = [row("rx-q-random", "Random server", "random"), row("rx-q-small", "Smallest server", "smallest"), row("rx-q-full", "Fullest server", "fullest"), row("rx-q-empty", "Emptiest with at least", "emptiest")] as const;
  const used = () => field.set({ value: String(n) }); // 0 or no number: say which one counts
  const field = textField({ label: "Min players", hideLabel: true, type: "number", value: String(n), maxLength: 2,
    onInput(v) { const c = parseCount(v); if (c === null) return; n = Math.min(99, Math.max(1, c)); try { localStorage.setItem(N_KEY, String(n)); } catch { /* only for this visit */ } },
    onSubmit() { used(); if (!store.wait) go("emptiest", "kit"); } });
  field.input.classList.add("rx-num"); field.input.addEventListener("blur", used);
  field.el.style.width = "52px"; field.input.style.textAlign = "center"; rows[3].el.style.flex = "1";
  const body = h("div", { id: "rx-quick", style: { width: "316px", margin: "-10px" } }, rows[0].el, rows[1].el, rows[2].el,
    h("div", { style: { display: "flex", alignItems: "center", gap: "8px", paddingRight: "12px" } }, rows[3].el, field.el, "players"), line);
  // up and down walk the rows, like in every menu
  body.addEventListener("keydown", (e) => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const all = [...body.querySelectorAll<HTMLElement>("button:not(:disabled),input")], at = all.indexOf((body.getRootNode() as ShadowRoot).activeElement as HTMLElement);
    all[(at + step + all.length) % all.length]?.focus();
  });
  const off = store.watch({ every: ctx.every, undo() {} }, () => { // undone below, when it closes
    for (const b of rows) b.set({ disabled: store.locked });
    if (store.wait) say(store.waitText); else if (/^Roblox is limiting requests/.test(words)) say("");
  });
  const mine = open = openPopover(anchor, { label: "Quick join", body, side: "down" });
  ctx.signal.addEventListener("abort", mine.close);
  void mine.closed.then(() => { off(); ctx.signal.removeEventListener("abort", mine.close); if (open === mine) open = null; });
}
