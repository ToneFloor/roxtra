// CHANGES THE ACCOUNT, off by default: select friends on their cards and remove them.
// A press on a card only marks somebody. Who is removed comes from Roblox's own friends list, asked again at that moment, and the confirm
// window shows exactly those people with their names from Roblox. Then one at a time, 600 ms apart, with Stop always there.
import { h, type Feature, type Start } from "../../../core";
import { many } from "../../../core/format";
import { button, icon, mount, pageCss, seen } from "../../../ui";
import { avatar } from "../../../ui/flow.shared";
import { iCheck } from "../../../ui/icons";
import { dock, toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { friendsOf, fullName, headshot, people, type Person } from "../data/api.shared";
import { forget, whyNot } from "../data/store.shared";
import { bulkSummary, resolveSelection } from "./bulk-run";
import { avatarBox, CARD, cardId, owner } from "./cards";
import { onGrid, type Grid } from "./tab.shared";
import { removeFriends } from "./unfriend";

export const feature: Feature = { on: { all: ["friends.categorize", "friends.bulkUnfriend"] }, pages: ["friends"], when: "idle" };

const CSS = `ul[data-rx-pick]>li.avatar-card{cursor:pointer}ul[data-rx-pick] a{cursor:pointer}
.rx-fc-sel{position:absolute;left:6px;bottom:6px;z-index:3;display:grid;place-items:center;width:24px;height:24px;border-radius:var(--rx-r1);background:var(--rx-surface-2);color:var(--rx-on-neg);box-shadow:var(--rx-shadow-1),inset 0 0 0 1.5px var(--rx-text-muted);cursor:pointer}
.rx-fc-sel>.k-ic{display:block;opacity:0;fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round;stroke-linejoin:round;transition:opacity var(--rx-dur-1) var(--rx-ease)}
.rx-fc-sel[aria-checked=true]{background:var(--rx-neg);box-shadow:var(--rx-shadow-1)}.rx-fc-sel[aria-checked=true]>.k-ic{opacity:1}
.rx-fc-sel:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}`;
const PEOPLE = ".who{display:grid;gap:8px;max-height:280px;margin-top:12px;overflow:auto;scrollbar-width:thin}.who>div{display:flex;align-items:center;gap:10px;min-width:0}.who>div>:last-child{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}";

export const start: Start = async (ctx) => {
  const me = await owner(ctx);
  if (!me || ctx.signal.aborted) return;
  pageCss(CSS);
  const picked = new Set<number>(), marks = new Map<HTMLElement, { id: number; el: HTMLElement }>();
  let grid: Grid | null = null, on = false, asking = false, run: AbortController | null = null;

  // ── the bar at the bottom ──
  const host = h("div"), root = mount(host, { signal: ctx.signal, closed: true, css: ".acts{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 8px 8px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-2);box-shadow:var(--rx-shadow-2)}.acts>p{min-width:120px;font-variant-numeric:tabular-nums}" });
  const line = h("p", { role: "status" });
  const go = button({ label: "Unfriend", kind: "danger", size: "s", onPress: () => void ask() });
  const clear = button({ label: "Clear", kind: "quiet", size: "s", onPress: () => { picked.clear(); draw(); } });
  const stop = button({ label: "Stop", size: "s", onPress: () => { stop.set({ label: "Stopping…", busy: true }); run?.abort(); } });
  root.box.append(h("div", { class: "acts", role: "group", "aria-label": "Selected friends" }, line, clear.el, go.el, stop.el));
  let undock: (() => void) | null = null;
  const pick = button({ label: "Select friends", kind: "quiet", size: "s", pressed: false, onPress: () => select(!on) });

  const draw = () => {
    for (const { id, el } of marks.values()) el.setAttribute("aria-checked", String(picked.has(id)));
    if (!run) line.textContent = picked.size ? `${picked.size} selected` : "Press the friends to remove";
    clear.el.hidden = !!run || !picked.size; go.el.hidden = !!run; stop.el.hidden = !run;
    go.set({ disabled: !picked.size, busy: asking });
  };
  const mark = (li: HTMLElement) => {
    const id = cardId(li);
    if (!id || marks.has(li)) return;
    const el = h("span", { class: "rx-fc-sel", role: "checkbox", tabindex: 0, "aria-label": `Select ${li.querySelector(".avatar-name,a.rx-rv-link")?.textContent?.trim() || `user ${id}`}` }, icon(iCheck, 16));
    marks.set(li, { id, el }); avatarBox(li).append(el);
  };
  const toggle = (li: HTMLElement, e: Event) => {
    e.preventDefault(); e.stopPropagation();
    const m = marks.get(li);
    // a script's click, a card the user can't see, a run that already has its list
    if (!m || !e.isTrusted || !seen(li) || run || asking) return;
    if (!picked.delete(m.id)) picked.add(m.id);
    draw();
  };
  const select = (now: boolean) => {
    if (now === on || (!now && run)) return;
    on = now;
    grid?.ul.toggleAttribute("data-rx-pick", on);
    pick.set({ pressed: on, label: on ? "Done" : "Select friends" });
    if (on) { for (const li of document.querySelectorAll<HTMLElement>(CARD)) mark(li); undock = dock(host, "middle"); }
    else { for (const m of marks.values()) m.el.remove(); marks.clear(); picked.clear(); undock?.(); undock = null; }
    draw();
  };

  // ── the removal ──
  const ask = async () => {
    if (!listen || run || asking || !picked.size) return;
    const { signal } = listen; // the grid's: on another tab of the page nobody is asked about it any more
    const left = () => signal.aborted || !on || !picked.size; // Clear and Done work meanwhile
    asking = true; draw();
    try {
      const all = await friendsOf({ signal }, me, true).catch(() => null);
      if (!all || left()) return void (left() || toast({ text: "Couldn't load your friends list. Nothing was changed.", kind: "bad" }));
      const who = resolveSelection(all, picked), ids = who.map((f) => f.id), n = ids.length;
      if (!n) return void toast({ text: "Nobody you selected is on your friends list any more.", kind: "bad" });
      const names = await people({ signal }, ids).catch(() => new Map<number, Person>()); // the question names them by id then
      if (left()) return;
      const rows = ids.map((id) => { const p = names.get(id), pic = h("span"), at = (src: string | null) => pic.replaceChildren(avatar({ name: p?.displayName ?? "?", src, size: 32 })); at(null); void headshot(ctx, id).then((src) => { if (src) at(src); }); return h("div", null, pic, h("span", null, p ? fullName(p, id) : `User ${id} (Roblox gave no name)`)); });
      const yes = await confirm({ title: `Unfriend ${many(n, "person", "people")}?`, confirm: `Unfriend ${n}`, danger: true, signal, body: [h("style", null, PEOPLE), h("p", null, "This can't be undone from here. You would have to send each of them a new friend request."), h("div", { class: "who", tabindex: 0 }, rows)] });
      if (!yes || signal.aborted) return;
      asking = false;
      await remove(ids);
    } finally { asking = false; draw(); }
  };
  const remove = async (ids: readonly number[]) => {
    const own = (run = new AbortController()), total = ids.length;
    line.textContent = `Removed 0 of ${total}`; draw();
    try {
      const all = await removeFriends(own, me, ids, {
        step: (done) => { line.textContent = `Removed ${done} of ${total}`; },
        wait: (s) => { line.textContent = `Roblox is limiting requests. Going on in ${Math.ceil(s)} s…`; },
        gone: (id) => {
          picked.delete(id); grid?.remove([id]);
          // saved one by one: a tab that closes now must not list them as "no longer your friend" later
          forget(me, [id]).catch((e: unknown) => { toast({ text: whyNot(e), kind: "bad" }); });
        },
      });
      if (!all) return void toast({ text: "Another list of changes is still running. Nobody was removed.", kind: "bad" });
      const said = bulkSummary(all, total);
      // nobody knows about these: if they are gone, it was you. If they are still friends, the next visit puts them back on the list
      if (said.unclear.length) forget(me, said.unclear).catch(() => {});
      toast({ text: said.text, kind: said.good ? "good" : "bad", ms: said.good ? 5000 : 0, ...(said.unclear.length ? { body: h("p", null, said.unclear.map((id, i) => [i ? ", " : "", h("a", { href: `https://www.roblox.com/users/${id}/profile`, target: "_blank", rel: "noopener" }, `User ${id}`)])) } : {}) });
    } finally { run = null; stop.set({ label: "Stop", busy: false }); draw(); }
  };

  // ── start ──
  ctx.each(CARD, (li) => {
    if (on) { mark(li); draw(); }
    return () => { marks.get(li)?.el.remove(); marks.delete(li); };
  }, { attrs: ["id"] });
  let listen: AbortController | null = null;
  onGrid(ctx, (g) => {
    if (!g) { run?.abort(); run = null; select(false); } // another tab of the page: the run ends before its next request
    listen?.abort(); listen = null; pick.el.remove(); grid = g;
    if (!g) return;
    g.tools.append(pick.el);
    listen = new AbortController();
    const card = (e: Event) => (on && e.target instanceof Element && !e.target.closest(".rx-fc-btn") ? e.target.closest<HTMLElement>("li.avatar-card") : null), o = { capture: true, signal: listen.signal };
    g.ul.addEventListener("click", (e) => { const li = card(e); if (li) toggle(li, e); }, o);
    g.ul.addEventListener("keydown", (e) => { const li = (e.key === " " || e.key === "Enter") && !e.repeat && e.target instanceof Element && e.target.matches(".rx-fc-sel") ? card(e) : null; if (li) toggle(li, e); }, o);
  });
  ctx.undo(() => { run?.abort(); listen?.abort(); select(false); });
};
