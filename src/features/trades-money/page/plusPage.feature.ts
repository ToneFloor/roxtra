// The Plus page: what Plus saved me, and how many Robux I may still send. Below Roblox's own content, read only on this page.
// Adapted from RoValra (GPL-3.0) src/content/features/plus/{stats,transferLimits}.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { dateTime } from "../../../core/format";
import { enter, mask, mount } from "../../../ui";
import { progress } from "../../../ui/flow.shared";
import { robux, whole } from "../money/format";
import { read, whoIs } from "../net";
import { limits, sentSince } from "../transfer/api";
import { DAY, MONTH, room, type Room } from "../transfer/limits";

const BOX = "#roblox-subscription-container", CSS = `section{max-width:640px;margin-top:32px}h2{margin:0 0 12px}.big{margin:0;font:700 28px/34px var(--rx-font);color:var(--rx-text-strong)}
dl{display:grid;grid-template-columns:1fr auto;gap:8px 16px;margin:16px 0 0}dd{margin:0;text-align:end;color:var(--rx-text-strong);font-weight:600}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:24px}.two h3{margin:0 0 4px}.two p{margin:8px 0 0}.two .num:not(p){margin-bottom:8px}.end{margin:16px 0 0}`;
export const feature: Feature = { on: { any: ["plus.stats", "plus.transferLimits"] }, pages: ["plus"], when: { near: BOX } };

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me) return;
  const host = h("div"), box = mount(host, { signal: ctx.signal, css: CSS }).box;
  ctx.place(host, { at: BOX, where: "last" });
  const part = (id: "plus.stats" | "plus.transferLimits", draw: () => Promise<HTMLElement | null>) => {
    let late: (() => void) | null = null;
    const place = h("div"), show = async (): Promise<void> => {
      if (!ctx.get(id)) return void place.replaceChildren();
      const el = place.firstChild ? null : await draw().catch(() => { late ??= ctx.after(30_000, () => void show()); return null; }); // no answer: no section, rather than one full of zeros, and asked once more
      if (el && ctx.get(id) && !ctx.signal.aborted) { place.replaceChildren(el); void enter(el); }
    };
    box.append(place);
    ctx.watch([id], () => void show());
    void show();
  };
  part("plus.stats", async () => {
    const b = await read(ctx, "https://apis.roblox.com/roblox-subscriptions/v1/roblox-plus/benefits", { private: true, retry: false, parse: (v) => v as Record<string, unknown> | null });
    const n = (key: string) => { const v = b?.[key]; return typeof v === "number" && v >= 0 ? v : null; }, saved = n("robuxSavedWithPlus");
    if (saved === null || /robux sent to friends/i.test(document.querySelector(BOX)?.textContent ?? "")) return null; // Roblox shows them itself
    const rows = ([["Items bought for less", "itemsBoughtWithPlusDiscount"], ["Free private servers", "privateServersCreatedForFree"], ["Robux sent to friends", "robuxSentToFriends"]] as const).map(([name, key]) => [h("dt", null, name), h("dd", { class: "num" }, n(key) === null ? "Unknown" : whole(n(key)!))]);
    return h("section", { "aria-label": "Your savings with Plus" }, h("h2", null, "Your savings with Plus"), mask(h("div", null, h("p", { class: "big num" }, `${robux(saved)} saved`), h("dl", null, rows)), "amounts"), h("p", { class: "small muted end" }, "Roblox's own count, about a day behind."));
  });
  part("plus.transferLimits", async () => {
    const max = await limits(ctx), now = Date.now(), sent = await sentSince(ctx, me, now - MONTH).catch(() => null);
    const span = (name: string, r: Room | null, limit: number) => h("div", null, h("h3", null, name), h("div", { class: "num" }, r ? [h("b", null, robux(r.left)), ` left of ${robux(limit)}`] : `At most ${robux(limit)}`),
      r && [progress({ label: `${name}: sent ${robux(r.used)} of ${robux(limit)}`, value: limit ? Math.min(1, r.used / limit) : 1 }).el, h("p", { class: "small muted num" }, r.next ? `${robux(r.used)} sent. ${robux(r.next.amount)} more from ${dateTime(r.next.at)}` : "Nothing sent")]);
    return h("section", { "aria-label": "Robux you can still send" }, h("h2", null, "Robux you can still send"), mask(h("div", { class: "two" }, span("In 24 hours", sent && room(sent, max.daily, DAY, now), max.daily), span("In 30 days", sent && room(sent, max.monthly, MONTH, now), max.monthly)), "amounts"),
      h("p", { class: "small muted end" }, sent ? "Worked out from your transfers." : "Your transfers couldn't be read, so what is left is unknown."));
  });
};
