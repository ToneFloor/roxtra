// One server, drawn once and then only changed where it changed.
import { h, type Ctx } from "../../../core";
import { button, iconButton, mask, tip } from "../../../ui";
import { avatar, badge, progress, reorder, rollingNumber } from "../../../ui/flow.shared";
import { toast } from "../../../ui/toast.shared";
import { iLink } from "../../../ui/icons";
import { FPS_LAGGY, FPS_OK, friendLabel, health, isServerId, joinUrl, PING_LAGGY, PING_OK, type Srv } from "./model.shared";

export const CARD_CSS = `
.sv{display:flex;flex-direction:column;gap:12px;min-width:0;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}
.sv.rx-friend{box-shadow:inset 0 0 0 1px var(--rx-emph)}
.sv .faces{display:flex;height:36px}.sv .faces>*{flex:none;margin-right:-8px;width:36px;height:36px;border-radius:50%;background-color:var(--rx-surface-3);box-shadow:0 0 0 2px var(--rx-surface-1)}
.sv .more{display:grid;place-items:center;font-size:12px;font-weight:600;color:var(--rx-text-muted)}
.sv .cnt{display:flex;align-items:baseline;gap:5px;margin-bottom:8px}.sv .cnt b{font-size:16px}
.sv .inf{display:flex;flex-wrap:wrap;align-items:center;gap:4px 10px;min-height:20px;font-size:13px;color:var(--rx-text-muted)}
.sv .rx-fr{font-size:13px;font-weight:600;color:var(--rx-text-strong)}
.sv .sid{all:unset;cursor:pointer;font-size:12px;color:var(--rx-text-muted)}.sv .sid:hover{color:var(--rx-text-strong)}.sv .sid:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px;border-radius:2px}
.sv .end{display:flex;gap:4px;margin-top:auto}.sv .end>:first-child{flex:1}`;

export const copy = (text: string, done: string): void => void navigator.clipboard.writeText(text).then(() => toast({ text: done, kind: "good" }), () => toast({ text: "Your browser refused to copy it.", kind: "bad" }));
/** A normal click joins inside ROXTRA. Ctrl, Shift, Alt and the middle button keep their meaning: it is a real link. */
export const plain = (e: MouseEvent): boolean => { if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return false; e.preventDefault(); return true; };

const HEALTH = { good: ["Good", "good"], ok: ["OK", "warn"], poor: ["Poor", "bad"] } as const;
function facts(s: Srv, withHealth: boolean): HTMLElement[] {
  const out: HTMLElement[] = [], x = health(s);
  const hint = (el: HTMLElement, text: string) => { el.title = text; return el; };
  if (withHealth) {
    if (x.laggy) out.push(hint(badge("Laggy", { tone: "bad", dot: true }), `Server fps under ${FPS_LAGGY}, ping over ${PING_LAGGY} ms, or both weak (fps under ${FPS_OK} and ping over ${PING_OK} ms).`));
    else if (x.level !== "unknown") out.push(hint(badge(HEALTH[x.level][0], { tone: HEALTH[x.level][1], dot: true }), "The worse of fps (60 is perfect) and ping. A hint only."));
  }
  const number = (v: number | null, unit: string, what: string) => hint(h("span", { class: `num rx-${what}` }, v === null ? `— ${unit}` : `${Math.round(v)} ${unit}`), v === null ? `Roblox has not reported this server's ${what} yet. Refresh asks again.` : `Server ${what}`);
  out.push(number(s.ping, "ms", "ping"), number(s.fps, "fps", "fps"));
  return out;
}

export type CardData = { server: Srv; friends: readonly string[]; health: boolean; /** Pictures of the first players: undefined is still coming. */ tokens: readonly string[] };
export type Card = { readonly el: HTMLElement; set(d: CardData): void; /** A player's picture arrived. */ face(token: string, src: string): void };

export function serverCard(ctx: Ctx, placeId: number, first: CardData, join: (press: MouseEvent, id: string) => void, extra: (s: Srv) => HTMLElement | null): Card {
  const { id } = first.server;
  const count = rollingNumber(first.server.playing), max = h("span", { class: "muted" }), bar = progress({ label: "Players", value: 0 });
  const faces = h("div", { class: "faces", "aria-hidden": "true" }), info = h("div", { class: "inf rx-chips" }), names = mask(h("div", { class: "rx-fr", hidden: true }), "friends");
  const go = button({ label: "Join", size: "s", href: joinUrl(placeId, id), onPress: (e) => { if (plain(e)) join(e, id); } });
  go.el.classList.add("rx-join");
  const sid = mask(tip(h("button", { type: "button", class: "sid rx-sid" }, `ID: ${id.slice(0, 8)}`), "servers", `Copy the server ID ${id}`), "servers");
  ctx.on(sid, "click", () => copy(id, "Server ID copied"));
  const link = iconButton({ icon: iLink, label: "Copy a link to this server", size: "s", onPress: () => copy(joinUrl(placeId, id), "Copied. The link opens this exact server.") });
  const more = extra(first.server);
  const el = h("li", { class: "sv rx-row", "data-id": id }, faces, names, h("div", null, h("div", { class: "cnt num rx-count" }, h("b", null, count.el), max), bar.el), info, more, sid, h("div", { class: "end" }, go.el, link.el));

  let was: CardData | null = null;
  const drawFaces = (d: CardData) => {
    const n = Math.min(5, d.server.playing);
    faces.replaceChildren(...Array.from({ length: n }, (_, i) => h("span", { "data-tok": d.tokens[i] ?? null })), ...(d.server.playing > 5 ? [h("span", { class: "more num" }, `+${d.server.playing - 5}`)] : []));
  };
  const set = (d: CardData) => {
    const s = d.server, o = was?.server;
    if (!was || o?.playing !== s.playing || was.tokens.join() !== d.tokens.join()) drawFaces(d);
    if (o?.playing !== s.playing || o.max !== s.max) {
      count.set({ value: s.playing }); max.textContent = `of ${s.max} players`; bar.set({ value: s.playing / s.max });
      go.el.setAttribute("aria-label", `Join server with ${s.playing} of ${s.max} players`);
    }
    if (!was || o?.ping !== s.ping || o.fps !== s.fps || was.health !== d.health) info.replaceChildren(...facts(s, d.health));
    if (was?.friends.join() !== d.friends.join()) { names.textContent = d.friends.length ? `Friends: ${friendLabel(d.friends)}` : ""; names.hidden = !d.friends.length; el.classList.toggle("rx-friend", d.friends.length > 0); }
    was = d;
  };
  set(first);
  return { el, set, face(token, src) {
    for (const spot of faces.querySelectorAll<HTMLElement>("[data-tok]")) if (spot.dataset["tok"] === token && !spot.firstChild) { const a = avatar({ name: " ", src, size: 36 }); a.firstChild?.remove(); spot.append(a); }
  } };
}

/** A small row for a server above the list: friends' servers and recent ones. */
export const LINE_CSS = `
.lines{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:8px;position:relative}
.ln{display:flex;align-items:center;gap:8px;min-width:0;min-height:56px;padding:8px 8px 8px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}
.ln>div{flex:1;min-width:0}.ln b,.ln .small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`;
export function line(o: { id: string; title: string; private?: string; sub: string; end: readonly (HTMLElement | null)[]; class?: string }): HTMLElement {
  const title = h("b", { class: o.class ?? null }, o.title);
  return h("li", { class: "ln rx-line", "data-id": isServerId(o.id) ? o.id : "" }, h("div", null, o.private ? mask(title, o.private) : title, h("span", { class: "muted small num rx-count" }, o.sub)), o.end);
}
/** Puts `next` into `box`. What stays keeps its element; what is on its way out is left to go. */
export function arrange(box: HTMLElement, next: readonly HTMLElement[]): void {
  const now = [...box.children].filter((c) => !c.hasAttribute("data-rx-leaving"));
  if (now.length !== next.length || next.some((el, i) => el !== now[i])) void reorder(box, () => {
    for (const el of now) if (!next.includes(el as HTMLElement)) el.remove();
    let at = box.firstElementChild;
    for (const el of next) {
      while (at?.hasAttribute("data-rx-leaving")) at = at.nextElementSibling;
      if (at === el) at = at.nextElementSibling; else box.insertBefore(el, at);
    }
  });
}
