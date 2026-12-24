// "Community tools" on a community's Configure page: a closed card below Roblox's own content, and a button beside "Back to Community" that opens it.
// Nothing is asked before it is opened. Which community it is comes from ?id=, and only from there.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { whoIs } from "../../core/net";
import { readFor, updateFor } from "../../core/store";
import { button, isStill, mount } from "../../ui";
import { disclosure, failed, skeleton, swap } from "../../ui/flow.shared";
import { configureId, isConfigurePath } from "./public";

const OPEN = "rx.groups.cfgOpen"; // per account
export const feature: Feature = { on: "groups.configTools", pages: ["communities"], when: { near: "#content" } };

const CSS = `.card{margin-top:var(--rx-s5);padding:0 16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}
.bar{display:flex;flex-wrap:wrap;align-items:end;gap:var(--rx-s3);margin-bottom:var(--rx-s3)}.bar.mid{align-items:center}.bar .grow{flex:1 1 200px}.say{margin-bottom:var(--rx-s3)!important}.chips{display:flex;flex-wrap:wrap;gap:var(--rx-s2);margin-bottom:var(--rx-s3)}.foot{display:flex;flex-wrap:wrap;gap:var(--rx-s2);margin-top:var(--rx-s3)}
.scroll{max-height:560px;overflow:auto;border-radius:var(--rx-r2);box-shadow:inset 0 0 0 1px var(--rx-line);background:var(--rx-surface-0)}.scroll>*{min-width:640px}
.who{display:flex;align-items:center;gap:var(--rx-s2);min-width:0}.who>div{min-width:0}.who a{color:var(--rx-text-strong);font-weight:600;text-decoration:none}.who a:hover{text-decoration:underline}
.bulk{margin-bottom:var(--rx-s3);padding:var(--rx-s3);border-radius:var(--rx-r2);background:var(--rx-surface-2)}.yes{color:var(--rx-pos);font-weight:600}h3.sub{margin:var(--rx-s5) 0 var(--rx-s3)!important}`;

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  let shown: number | null = null, off = () => {};
  const follow = () => {
    const gid = isConfigurePath(location.pathname) ? configureId(location.search) : null;
    if (gid === shown) return;
    off(); shown = gid;
    off = gid ? card(ctx, gid, me) : () => {};
  };
  ctx.url(follow); ctx.undo(() => off());
  follow();
};

function card(page: Ctx, gid: number, me: number): () => void {
  const life = new AbortController(), host = h("section", { id: "rx-gc", "aria-label": "ROXTRA community tools", style: { scrollMarginTop: "var(--rx-top)" } }), root = mount(host, { signal: life.signal, css: CSS });
  let loaded = false;
  const fill = () => {
    const box = h("div", null, skeleton("text", { count: 4 }));
    if (loaded) return box;
    loaded = true;
    const go = () => { import("./config-tabs").then((m) => m.tools({ page, life, host, gid, me })).then((el) => { void swap(box, el); }, (e: unknown) => { void swap(box, failed("Couldn't load the community tools.", e, () => { void swap(box, skeleton("text", { count: 4 })); go(); })); }); };
    go();
    return box;
  };
  const tools = disclosure({ label: "Community tools", body: fill, onToggle: (on) => { remember(on); } });
  const remember = (on: boolean) => { updateFor(me, [OPEN], () => ({ [OPEN]: on })).catch(() => {}); }; // only how the card stood: not worth a message
  root.box.append(h("div", { class: "card" }, tools.el));
  const away = [page.place(host, { at: "#content", where: "last" })];

  const jump = h("span", { class: "rx-gc-jump", style: { marginInlineStart: "12px" } });
  mount(jump, { signal: life.signal }).box.append(button({ label: "Community tools", size: "s", onPress: () => { tools.set({ open: true }); remember(true); host.scrollIntoView({ behavior: isStill() ? "auto" : "smooth", block: "start" }); } }).el);
  away.push(page.place(jump, { at: () => document.querySelector(`#content a[href*="/communities/${gid}"],#content a[href*="/groups/${gid}"]`), where: "after" })); // the first one is "Back to Community"

  readFor(me, [OPEN]).then((s) => { if (s[OPEN] === true && !loaded && !life.signal.aborted) tools.set({ open: true }); }, () => {});
  return () => { life.abort(); for (const out of away) void out(); };
}
