// The card of a friend on a game tile: who it is and four numbers. Opens by itself after a moment, never takes the focus.
import { h, type Ctx } from "../../../core";
import { date } from "../../../core/format";
import { count, text, thumb } from "../../../core/lookups";
import { read } from "../../../core/net";
import { button, enter, exit, mask, mount } from "../../../ui";
import { failed, skeleton, swap } from "../../../ui/flow.shared";
import { shortCount } from "./logic";
import { hold } from "./overlay.shared";

const CSS = `.c{box-sizing:border-box;width:280px;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-2);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:400 13px/1.4 var(--rx-font)}
.w{display:flex;align-items:center;gap:12px;min-width:0}.w img{width:64px;height:64px;flex:none;border-radius:50%;background:var(--rx-surface-3);object-fit:cover}.w div{min-width:0}.n{font-weight:700;font-size:16px;color:var(--rx-text-strong)}.n,.u{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.u,dt,.f{color:var(--rx-text-muted);font-size:12px}
dl{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:14px 0}dd{margin:0;font-weight:700;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}dl div{display:flex;flex-direction:column-reverse}.f{display:flex;align-items:center;justify-content:space-between;gap:8px}`;
export type PlayerCard = { open(at: HTMLElement, uid: number): void; leave(): void };

export function playerCard(ctx: Ctx): PlayerCard {
  let shown: { host: HTMLElement; uid: number; close(): void } | null = null, out = () => {};
  const leave = () => { out(); out = ctx.after(220, () => shown?.close()); };
  const show = (at: HTMLElement, uid: number) => {
    out();
    if (shown?.uid === uid) return;
    shown?.close();
    // the browser's top layer: over Roblox's own layers and never clipped by a row
    const host = h("div", { class: "rx-tb-card", role: "dialog", "aria-label": "Player card", popover: "manual", style: { position: "fixed", inset: "auto", margin: "0", padding: "0", border: "0", background: "none", overflow: "visible" } });
    document.body.append(host);
    const root = mount(host, { css: CSS }), life = new AbortController(), free = hold(), box = h("div", { class: "c" }, skeleton("text", { count: 4 }));
    mask(box, "friends");
    root.box.append(box);
    host.showPopover();
    const place = () => {
      const a = at.getBoundingClientRect(), w = host.offsetWidth, t = host.offsetHeight;
      Object.assign(host.style, { left: `${Math.max(8, Math.min(innerWidth - w - 8, a.left))}px`, top: `${a.bottom + 8 + t > innerHeight - 8 ? Math.max(8, a.top - t - 8) : a.bottom + 8}px` });
    };
    place();
    void enter(box, { from: "up" });
    const mine = shown = { host, uid, close() {
      if (shown === mine) shown = null;
      life.abort(); free();
      void exit(box, { to: "fade" }).then(() => root.destroy());
    } };
    host.addEventListener("pointerenter", () => out()); host.addEventListener("pointerleave", leave);
    const o = { signal: life.signal, capture: true, passive: true };
    addEventListener("keydown", (e) => { if (e.key === "Escape") mine.close(); }, o);
    addEventListener("scroll", () => mine.close(), o);
    const load = async (): Promise<void> => {
      const F = `https://friends.roblox.com/v1/users/${uid}`, ask = { signal: AbortSignal.any([ctx.signal, life.signal]) };
      const n = (what: string) => read(ask, `${F}/${what}/count`, { maxAge: 600_000, retry: false, parse: (v) => count((v as { count?: unknown } | null)?.count) }).catch(() => null);
      let bad: unknown;
      const [who, ...counts] = await Promise.all([read(ask, `https://users.roblox.com/v1/users/${uid}`, { maxAge: 600_000, retry: false, parse: (v) => { const r = v as Record<string, unknown> | null; if (!text(r?.["name"], 40)) throw new Error("No name in the answer"); return r; } }).catch((e: unknown) => { bad = e; return null; }), n("friends"), n("followers"), n("followings")]);
      if (life.signal.aborted) return;
      const name = text(who?.["name"], 40), img = h("img", { alt: "", decoding: "async" });
      void thumb(ask, "users/avatar-headshot", uid, "150x150").then((u) => { if (u) img.src = u; }, () => {});
      const joined = date(text(who?.["created"]));
      void swap(box, name ? [
        h("div", { class: "w" }, img, h("div", {}, h("div", { class: "n" }, text(who?.["displayName"], 40) ?? name), h("div", { class: "u" }, `@${name}`))),
        h("dl", {}, ["Friends", "Followers", "Following"].map((label, i) => h("div", {}, h("dt", {}, label), h("dd", {}, shortCount(counts[i]))))),
        h("div", { class: "f" }, h("span", {}, joined && `Joined ${joined}`), button({ label: "View profile", kind: "quiet", size: "s", href: `https://www.roblox.com/users/${uid}/profile` }).el),
      ] : failed("Couldn't load this player.", bad, () => { box.replaceChildren(skeleton("text", { count: 4 })); void load(); }), { from: "fade" });
      place();
    };
    void load();
  };
  ctx.undo(() => shown?.close());
  return { open: show, leave };
}
