// Equip multiple accessories: Roblox's own editor handles every press; the list it saves is corrected so the other accessories stay on.
// stack.early.ts holds the save in the page's world, look/stacker.ts decides, this file connects them and puts Roblox's check marks right.
import type { Feature, Start } from "../../../core";
import { onWorn, wornNow } from "../api/avatar.shared";
import { makeStacker, readMessage } from "../look/stacker";
import { assetOf, CARD, redraw, THUMB, touched } from "./page.shared";

export const feature: Feature = { on: "avatar.gridMulti", pages: ["avatar"], when: { near: "li.item-card" } };

const E = "rx-gm-5c1e83";
const CHECK = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='12' cy='12' r='12' fill='%23000' fill-opacity='.55'/%3E%3Cpath d='M6.5 12.5l3.5 3.5 7.5-8' fill='none' stroke='%23fff' stroke-width='2.6' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E")`;
const CSS = `li.item-card[data-rx-worn] :is(.item-card-equipped,.icon-check-selection,[class*=checkmark],[class*=check-selection],[class*=selected-icon]){display:none!important}
li.item-card[data-rx-worn] .item-card-thumb{position:relative}
li.item-card[data-rx-worn] .item-card-thumb::after{content:"";position:absolute;top:6px;right:6px;width:24px;height:24px;background:${CHECK} center/contain no-repeat;pointer-events:none;opacity:0;scale:.8;transition:opacity var(--rx-dur-1) var(--rx-ease),scale var(--rx-dur-1) var(--rx-ease)}
li.item-card[data-rx-worn="1"] .item-card-thumb::after{opacity:1;scale:1}`;

export const start: Start = (ctx) => {
  let worn: Set<number> | null = null; // only while Roblox's own marks are wrong
  const cards = new Set<HTMLElement>();
  const mark = (li: HTMLElement) => { const id = assetOf(li); if (worn && id) li.dataset["rxWorn"] = worn.has(id) ? "1" : "0"; else delete li.dataset["rxWorn"]; };
  ctx.each(`li.item-card ${THUMB}`, (t: HTMLElement) => {
    const li = t.closest<HTMLElement>("li.item-card");
    if (!li) return;
    cards.add(li); mark(li);
    return () => { cards.delete(li); delete li.dataset["rxWorn"]; };
  }, { attrs: ["data-thumbnail-target-id"] });
  ctx.style(CSS);

  const stacker = makeStacker({
    reread: () => wornNow(ctx).then((l) => l.assets, () => null),
    seen({ ids, stale, fixed }) {
      worn = stale ? new Set(ids) : null;
      cards.forEach(mark);
      if (fixed) redraw();
      touched();
    },
  });
  const say = (detail: string) => document.dispatchEvent(new CustomEvent(`${E}-x`, { detail }));
  ctx.on(document, `${E}-p`, (e: Event) => {
    const m = readMessage((e as CustomEvent).detail);
    if (!m) return;
    if (!("b" in m)) { stacker.heard(m); return; }
    const send = (b: string | null) => { say(JSON.stringify({ n: m.n, b })); }, a = stacker.ask(m.n, m.b);
    if (a instanceof Promise) void a.then(send); else send(a);
  });
  ctx.on(window, "click", (e) => { const li = e.isTrusted ? (e.target as Element | null)?.closest?.(CARD) : null, id = li && assetOf(li); if (id) stacker.clicked(id); }, { capture: true });
  ctx.on(document, "pointerover", (e) => { if ((e.target as Element | null)?.closest?.("li.item-card")) stacker.warm(); }, { capture: true, passive: true });
  // another tab, the app or another part of ROXTRA may have changed the avatar
  let away = false;
  ctx.on(document, "visibilitychange", () => { if (document.hidden) away = true; else if (away) { away = false; void stacker.reread(); } });
  onWorn(ctx, (l) => stacker.own(l.assets));
  say("on");
  ctx.undo(() => say("off"));
};
