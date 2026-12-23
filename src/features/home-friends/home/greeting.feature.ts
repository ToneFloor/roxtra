// "Hello, <name>!" at the top of Home, with a line that changes on every visit.
import { h, type Feature, type Start } from "../../../core";
import { forgetPictures, thumb } from "../../../core/lookups";
import { whoIs } from "../../../core/net";
import { enter, mask, mount, tip } from "../../../ui";
import { swap } from "../../../ui/flow.shared";
import { greetings } from "../../look/public";
import { people } from "../data/api.shared";
import { FRIENDS } from "./dom";
import { keepHead, keptHead } from "./head";

export const feature: Feature = { on: "home.greeting", pages: ["home"], when: { appears: FRIENDS }, slot: { at: FRIENDS, where: "before", height: 112 } };

const CSS = `.in{display:flex;align-items:center;justify-content:center;gap:16px;height:112px}
.pic{flex:none;width:80px;height:80px;border-radius:50%;overflow:hidden;background:var(--rx-surface-3);display:grid;grid:100%/100%}.pic img{grid-area:1/1;width:100%;height:100%}
.text{display:grid;gap:2px;min-width:0}.hi{font:700 32px/38px var(--rx-font);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.say{max-width:640px;font-size:16px;line-height:22px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}`;
const LAST = "rx.motd.last"; // the line shown last time, so the next visit gets another one. A page script can change it: it is only text we compare with

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx), slot = ctx.slot;
  if (!me || !slot) return;
  const meta = document.querySelector<HTMLElement>('meta[name="user-data"]')?.dataset;
  let displayName = meta?.["displayname"]?.trim() ?? "", username = meta?.["name"]?.trim() ?? "";
  const [words, own] = await Promise.all([greetings(), displayName || username ? null : people(ctx, [me]).catch(() => null)]);
  if (own) { displayName = own.get(me)?.displayName ?? ""; username = own.get(me)?.name ?? ""; }
  if (ctx.signal.aborted) return;
  const root = mount(slot, { signal: ctx.signal, css: CSS });

  // the words never wait for the picture: Roblox may still be drawing it
  let face = keptHead(me), pic = h("span"), asked = 0, turn = 0, broke = false;
  const fill = () => {
    const src = face, img = h("img", { alt: "", src }), into = pic;
    img.onload = () => { if (src !== face) return; const old = [...into.children]; into.append(img); void enter(img, { from: "fade" }).then(() => { for (const o of old) o.remove(); }); };
    img.onerror = () => { if (src !== face) return; keepHead(me, face = null); if (!broke) { broke = true; void ask(); } };
  };
  // a changed avatar has another address: Roblox is asked at every visit, and again on the way back to this tab
  const ask = (my = ++turn): Promise<void> => ctx.again(async () => {
    if (my !== turn || !ctx.get("home.greetingAvatar")) return; // a later one asks now
    asked = Date.now();
    forgetPictures("users/avatar-headshot"); // the page keeps answers for 10 minutes, also while you change your avatar and come back
    const src = await thumb(ctx, "users/avatar-headshot", me);
    if (ctx.signal.aborted) return;
    if (src) { keepHead(me, src); if (src !== face) { face = src; fill(); } }
  });
  void ask();
  ctx.on(document, "visibilitychange", () => { if (!document.hidden && Date.now() - asked > 5000) void ask(); });
  ctx.watch(["home.greetingAvatar"], () => void ask());
  let line: string | null = null, from = "";
  const draw = () => {
    const source = ctx.get("home.greetingSource"), mine = ctx.get("home.greetingMine"), key = `${source}\n${mine}`;
    if (key !== from) { // another switch changed: keep today's line
      from = key;
      try { line = words.nextMessage(source, mine, localStorage.getItem(LAST)); if (line) localStorage.setItem(LAST, line); } catch { line = words.nextMessage(source, mine, null); }
    }
    const said = line ? words.fillMessage(line, { displayName, username, hour: new Date().getHours() }) : "", say = said ? tip(h("p", { class: "say" }, said), "ownName", said) : null;
    pic = h("span", { class: "pic" }); if (face) fill();
    return h("div", { class: "in" }, ctx.get("home.greetingAvatar") ? mask(pic, "ownName") : null, h("div", { class: "text" },
      mask(h("h2", { class: "hi" }, `Hello, ${displayName || username || "friend"}!`), "ownName"),
      ctx.get("home.greetingUsername") && username ? mask(h("div", { class: "muted" }, `@${username}`), "ownName") : null,
      say && line && words.usesName(line) ? mask(say, "ownName") : say));
  };
  void swap(root.box, draw(), { from: "fade" });
  ctx.watch(["home.greetingAvatar", "home.greetingUsername", "home.greetingSource", "home.greetingMine"], () => void swap(root.box, draw(), { from: "fade" }));
};
