// Two sections at the end of Roblox's Plus page: what Plus saved, and how many Robux may still be sent. Only reads.
import { h, type Feature, type Start } from "../../../core";
import { dateTime } from "../../../core/format";
import { enter, mask, mount } from "../../../ui";
import { progress } from "../../../ui/flow.shared";
import { robux, whole } from "../money/format";
import { read, whoIs } from "../net";
import { limits, sentSince } from "../transfer/api";
import { DAY, MONTH, room } from "../transfer/limits";

const BOX = "#roblox-subscription-container";
export const feature: Feature = { on: { any: ["plus.stats", "plus.transferLimits"] }, pages: ["plus"], when: { near: BOX } };

const CSS = `
section{max-width:640px;margin-top:32px}h2{margin-bottom:12px}.big{font:700 24px/32px var(--rx-font);color:var(--rx-text-strong)}.end{margin-top:12px}
dl{margin:8px 0 0}dl div{display:flex;justify-content:space-between;gap:16px;padding:8px 0;border-top:1px solid var(--rx-line)}dd{margin:0;color:var(--rx-text-strong)}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:24px}.two>div{display:grid;gap:8px;align-content:start}`;

type Draw = (el: HTMLElement) => void;
const section = (name: string, private_: HTMLElement, end: string) => h("section", { "aria-label": name }, h("h2", null, name), mask(private_, "amounts"), h("p", { class: "end small muted" }, end));
const amount = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  const host = h("div"), saved = h("div"), sendable = h("div");
  mount(host, { signal: ctx.signal, css: CSS }).box.append(saved, sendable);
  ctx.place(host, { at: BOX, where: "last" });

  /** Follows its own switch. `make` throws for "ask again later", also after it drew what it knows. */
  function part(id: "plus.stats" | "plus.transferLimits", slot: HTMLElement, make: (draw: Draw) => Promise<void>): void {
    let turn = 0;
    const go = () => {
      const mine = ++turn;
      slot.replaceChildren();
      if (ctx.get(id)) void ctx.again(async () => {
        if (mine === turn) await make((el) => { if (mine === turn && !ctx.signal.aborted) { const first = !slot.firstChild; slot.replaceChildren(el); if (first) void enter(el); } });
      });
    };
    ctx.watch([id], go); go();
  }

  part("plus.stats", saved, async (draw) => {
    const shown = () => /robux sent to friends/i.test(document.querySelector(BOX)?.textContent ?? ""); // Roblox says it all itself to some
    if (shown()) return;
    const o = await read(ctx, "https://apis.roblox.com/roblox-subscriptions/v1/roblox-plus/benefits", { private: true, retry: false,
      parse: (v) => { const all = v as Record<string, unknown> | null, total = amount(all?.["robuxSavedWithPlus"]); if (total === null) throw new Error("No saved amount in the answer"); return { ...all, total }; } });
    if (shown()) return;
    const row = (name: string, key: string) => { const n = amount((o as Record<string, unknown>)[key]); return h("div", null, h("dt", null, name), h("dd", { class: "num" }, n === null ? "Unknown" : whole(n))); };
    draw(section("Your savings with Plus", h("div", null, h("p", { class: "big num" }, `${robux(o.total)} saved`),
      h("dl", null, row("Items bought for less", "itemsBoughtWithPlusDiscount"), row("Robux sent to friends", "robuxSentToFriends"), row("Free private servers", "privateServersCreatedForFree"))), "Counted by Roblox."));
  });

  part("plus.transferLimits", sendable, async (draw) => {
    const now = Date.now();
    let failed: unknown = null;
    const [most, sent] = await Promise.all([limits(ctx), sentSince(ctx, me, now - MONTH).catch((e: unknown) => { failed = e; return null; })]);
    const block = (name: string, limit: number, span: number) => {
      if (!sent) return h("div", null, h("h3", null, name), h("p", { class: "num" }, `At most ${robux(limit)}`));
      const { used, left, next } = room(sent, limit, span, now);
      return h("div", null, h("h3", null, name), h("p", { class: "num" }, h("b", null, robux(left)), ` left of ${robux(limit)}`), progress({ label: `${name}: sent ${robux(used)} of ${robux(limit)}`, value: limit ? Math.min(1, used / limit) : 1 }).el,
        h("p", { class: "small muted num" }, next ? `${robux(used)} sent. ${robux(next.amount)} more from ${dateTime(next.at)}` : "Nothing sent"));
    };
    draw(section("Robux you can still send", h("div", { class: "two" }, block("In 24 hours", most.daily, DAY), block("In 30 days", most.monthly, MONTH)), sent ? "Worked out from your transfers." : "Your transfers couldn't be read, so what is left is unknown."));
    if (!sent) throw failed; // never "nothing sent"
  });
};
