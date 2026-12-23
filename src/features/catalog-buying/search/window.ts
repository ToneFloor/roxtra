// Power Search: one box for people, experiences, items, communities, pages and your own lists. It opens pages and copies, it changes no account.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. rogold-deob/src/main-1.js (My Games Rr ~212416, Docs la ~218387, DevForum zl ~217751)
import { h, type Ctx } from "../../../core";
import { many } from "../../../core/format";
import { thumb, type ThumbKind } from "../../../core/lookups";
import { send } from "../../../core/messages";
import { viewer } from "../../../core/net";
import { enter, glide, icon, mask, oops, type Dialog } from "../../../ui";
import { failed, noMatch, reorder } from "../../../ui/flow.shared";
import { iBolt, iCheck, iExternal, iHistory, iSearch } from "../../../ui/icons";
import { copy, undoable } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { bookmarkedGames } from "../../discover-chat/public";
import { openPage } from "../../foundation/public";
import { readRecent } from "../../items/public";
import { changeHistory, historyResults, readHistory, type HistoryEntry } from "./history";
import { absoluteUrl, actionHref, actionsFor, buildGroups, flatten, groupJump, keyIntent, moveIndex, seeAllHref, type ActionId, type Group, type Intent } from "./list";
import { enabledSources, MIN, parseQuery, type Prefix, type Source, type SourceSwitch } from "./query";
import { idChoices, matchBookmarks, matchPages, matchViewed, type GroupId, type Result, type Thumb } from "./results";
import { ask, KEEP, Limited, NeedLogin } from "./sources";

const CSS = `.k-wn{width:min(700px,100%)!important}.k-bd{display:flex;flex-direction:column;padding:0!important;overflow:hidden!important}
.top{display:flex;align-items:center;gap:12px;padding:16px 20px 12px}.top>.k-ic{flex:none;color:var(--rx-text-muted)}
.rx-ps-in{flex:1;min-width:0;padding:4px 0;border:0;outline:0;background:none;color:var(--rx-text-strong);font:500 18px/1.4 var(--rx-font)}.rx-ps-in::placeholder{color:var(--rx-text-muted);opacity:1}
.rx-ps-mode{flex:none;padding:3px 10px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 12px/1.4 var(--rx-font)}.rx-ps-mode:empty{display:none}
#rx-ps-list{position:relative;flex:1;min-height:0;overflow:auto;padding:0 8px 8px;overscroll-behavior:contain;scrollbar-width:thin}
.hl{position:absolute;border-radius:var(--rx-r2);background:var(--rx-hover);pointer-events:none}.hl[hidden]{display:none}
.rx-ps-hd{display:flex;align-items:center;justify-content:space-between;padding:10px 12px 4px;color:var(--rx-text-muted);font:600 12px/1.4 var(--rx-font)}.rx-ps-hd a{color:inherit;text-decoration:none}.rx-ps-hd a:hover{color:var(--rx-text-strong);text-decoration:underline}
.rx-ps-row{position:relative;display:flex;align-items:center;gap:12px;box-sizing:border-box;min-height:52px;padding:6px 12px;border-radius:var(--rx-r2);cursor:pointer}
.th{display:grid;place-items:center;flex:none;width:40px;height:40px;overflow:hidden;border-radius:var(--rx-rp);background:var(--rx-surface-3);color:var(--rx-text-muted)}.th.o{border-radius:50%}.th img{display:block;width:100%;height:100%;object-fit:cover}
.x{flex:1;min-width:0}.rx-ps-t,.rx-ps-s{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rx-ps-t{color:var(--rx-text-strong);font:600 14px/1.4 var(--rx-font)}.rx-ps-t a{color:inherit;text-decoration:none}.rx-ps-t .k-ic{margin-left:4px;vertical-align:-2px;color:var(--rx-text-muted)}.rx-ps-s{color:var(--rx-text-muted);font:400 12px/1.4 var(--rx-font)}
.rx-ps-acts{display:none;flex:none;gap:2px}[aria-selected=true]>.rx-ps-acts{display:flex}
.rx-ps-acts button,.chips button{border:0;border-radius:var(--rx-pill);background:none;color:var(--rx-text);font:600 12px/1 var(--rx-font);cursor:pointer}.rx-ps-acts button{padding:8px 10px}.chips button{padding:8px 12px;background:var(--rx-surface-3)}.rx-ps-acts button:hover,.chips button:hover{background:var(--rx-press);color:var(--rx-text-strong)}
.chips{display:flex;flex-wrap:wrap;gap:6px;padding:8px 12px 12px}.chips b{margin-right:4px;color:var(--rx-text-strong)}.rx-ps-msg{padding:12px;color:var(--rx-text-muted);font:400 13px/1.5 var(--rx-font)}
.foot{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:20px;padding:10px 20px 12px;border-top:1px solid var(--rx-line);color:var(--rx-text-muted);font:400 12px/1.4 var(--rx-font)}.rx-ps-status{text-align:right}.rx-ps-status.warn{color:var(--rx-text-strong);font-weight:600}@media (max-width:600px){.keys{display:none}}`;
const PICTURE: Record<Thumb["type"], readonly [ThumbKind, string]> = { headshot: ["users/avatar-headshot", "150x150"], game: ["games/icons", "150x150"], asset: ["assets", "150x150"], bundle: ["bundles/thumbnails", "150x150"], group: ["groups/icons", "150x150"] };
/** prefix -> its group, the word in the box, the hint */
const MODE: Record<Prefix, readonly [GroupId, string, string]> = {
  "@": ["users", "People", "Type a username or display name"], "#": ["games", "Games", "Type a game name"], "$": ["items", "Marketplace", "Type an item or bundle name"], "&": ["groups", "Communities", "Type a community name"], ">": ["pages", "Pages", ""],
  "~": ["mygames", "My games", "Type part of the name of one of your games (logged in)"], "/": ["docs", "Creator Docs", "Search the Creator Docs: engine API and guides"], "?": ["devforum", "DevForum", "Search the DevForum (add #category to narrow, e.g. #bug-reports)"],
};
const SOURCES: readonly Source[] = ["exact", "users", "games", "items", "groups", "mygames", "docs", "devforum"], SWITCHES = SOURCES.filter((s): s is SourceSwitch => s !== "exact");
const PRIVATE: ReadonlySet<GroupId> = new Set<GroupId>(["history", "bookmarks", "viewed", "mygames"]);
/** Answers of this page: a text typed again shows its rows at once. An old answer is shown while the new one is on its way. */
const known = new Map<string, { found: Result[]; at: number }>();

let shown: { d: Dialog; type(text: string): void; input: HTMLInputElement } | null = null;

/** Open the window, or the box again when it is open. `text`: already typed. */
export function open(ctx: Ctx, text?: string): void {
  if (ctx.signal.aborted || !ctx.get("search.enabled")) return;
  if (shown) { if (text !== undefined) shown.type(text); shown.input.focus(); shown.input.select(); return; }
  let me = viewer();
  const on = () => Object.fromEntries(SWITCHES.map((s) => [s, ctx.get(`search.${s}`)])) as Record<SourceSwitch, boolean>;
  const mine = { bookmarks: [] as Awaited<ReturnType<typeof bookmarkedGames>>, viewed: [] as Awaited<ReturnType<typeof readRecent>>, history: [] as HistoryEntry[] };
  let parsed = parseQuery(""), net = new AbortController(), pause = () => {}, moved = false, active = "", order: GroupId[] = [], groups: Group[] = [], flat: Result[] = [], saving: Promise<unknown> = Promise.resolve();
  let pool = new Map<Source, Result[]>(), busy = new Set<Source>(), limited = false, login = false, broken = false, bad: unknown;

  // ── what is on screen ──
  const input = h("input", { class: "rx-ps-in", type: "text", role: "combobox", autocomplete: "off", spellcheck: "false", autocapitalize: "off", maxlength: "100", placeholder: "Search Roblox", autofocus: "",
    "aria-label": "Search Roblox", "aria-expanded": "true", "aria-controls": "rx-ps-list", "aria-autocomplete": "list" });
  const mode = h("span", { class: "rx-ps-mode", "aria-hidden": "true" }), light = h("div", { class: "hl", hidden: true }), box = h("div"), list = h("div", { id: "rx-ps-list", role: "listbox", "aria-label": "Search results" }, light, box);
  const status = h("div", { class: "rx-ps-status", role: "status" }), aloud = h("div", { class: "sr", role: "status" });
  const d = openDialog({ title: "Power Search", at: "top", size: "l", css: CSS, signal: ctx.signal, onClose: () => { shown = null; net.abort(); pause(); }, body: [
    h("div", { class: "top" }, icon(iSearch, 20), input, mode), list, h("div", { class: "foot" }, h("span", { class: "keys" }, "↑↓ move · Tab next group · Enter open · Ctrl+Enter new tab"), status), aloud] });
  const say = (t: string) => { status.className = "rx-ps-status"; status.textContent = t; };

  const at = () => flat.findIndex((r) => id(r) === active), id = (r: Result) => `${r.group}|${r.key}`;
  const drawn = new Map<string, { el: HTMLElement; made: string }>(), parts = new Map<GroupId, HTMLElement>();
  /** The same row keeps its element: nothing under the pointer is replaced when another answer comes in. */
  function row(r: Result): HTMLElement {
    const k = id(r), made = `${r.title}\n${r.sub}\n${r.badge}`, old = drawn.get(k);
    if (old?.made === made) return old.el;
    const pic = h("div", { class: `th${r.thumb?.type === "headshot" ? " o" : ""}`, "aria-hidden": "true" }, r.thumb ? null : icon(r.kind === "history" ? iHistory : r.run ? iBolt : iExternal, 18));
    if (r.thumb) { const [kind, size] = PICTURE[r.thumb.type]; void thumb({ signal: d.root.signal }, kind, r.thumb.id, size).then((u) => { if (u) { const img = h("img", { src: u, alt: "" }); pic.replaceChildren(img); void enter(img, { from: "fade" }); } }, () => {}); }
    const press = (label: string, title: string, run: () => void) => { const b = h("button", { type: "button", tabindex: "-1", title }, label); b.addEventListener("click", (e) => { e.stopPropagation(); run(); }); return b; };
    const acts = r.kind === "history" ? [press("Remove", "Remove from recent searches (Shift+Delete)", () => void forget(r.title))] : actionsFor(r).filter((a) => a.id !== "open").map((a) => press(a.label, a.key ? `${a.label} (${a.key})` : a.label, () => void act(a.id, r)));
    const el = h("div", { class: "rx-ps-row", role: "option", id: `rx-ps-o-${domId(k)}`, "aria-selected": "false" }, pic,
      h("div", { class: "x" }, h("div", { class: "rx-ps-t" }, r.href && !r.run ? h("a", { href: r.href, tabindex: "-1" }, r.title) : r.title, r.badge && h("span", { title: r.badge, "aria-label": r.badge }, icon(iCheck, 14))), r.sub && h("div", { class: "rx-ps-s" }, r.sub)),
      acts.length ? h("div", { class: "rx-ps-acts" }, acts) : null);
    if (PRIVATE.has(r.group)) mask(el, "roxtra");
    el.addEventListener("pointermove", () => { if (active !== k) choose(flat.findIndex((x) => id(x) === k), false); });
    el.addEventListener("click", (e) => {
      if ((e.target as Element).closest("a") && (e.ctrlKey || e.metaKey || e.shiftKey)) return; // the browser opens the real link
      e.preventDefault(); void act(e.ctrlKey || e.metaKey ? "newtab" : "open", r);
    });
    drawn.set(k, { el, made });
    return el;
  }
  function group(g: Group): HTMLElement {
    let el = parts.get(g.id);
    if (!el) parts.set(g.id, el = h("div", { role: "group", "aria-labelledby": `rx-ps-g-${g.id}` }, h("div", { class: "rx-ps-hd", role: "presentation" }, h("span", { id: `rx-ps-g-${g.id}` }, g.label), h("a", { tabindex: "-1" }, "See all"))));
    const all = el.querySelector<HTMLAnchorElement>(".rx-ps-hd a")!, to = seeAllHref(g.id, parsed.text);
    all.hidden = !to; if (to) all.href = to;
    keep(el, [el.firstElementChild as HTMLElement, ...g.items.map(row)]);
    return el;
  }
  /** Children in this order, touching only what differs. */
  function keep(parent: HTMLElement, want: readonly HTMLElement[]): void {
    for (const c of [...parent.children]) if (!want.includes(c as HTMLElement)) c.remove();
    want.forEach((w, i) => { if (parent.children[i] !== w) parent.insertBefore(w, parent.children[i] ?? null); });
  }
  const chips = h("div", { class: "chips" }, (Object.keys(MODE) as Prefix[]).filter((p) => { const g = MODE[p][0]; return g === "pages" ? ctx.get("search.local") : on()[g as SourceSwitch]; }).map((p) => {
    const b = h("button", { type: "button", tabindex: "-1" }, h("b", {}, p), MODE[p][1].toLowerCase().replace("creator docs", "Creator Docs").replace("devforum", "DevForum").replace("marketplace", "Marketplace"));
    b.addEventListener("click", () => type(p));
    return b;
  }));
  function message(): HTMLElement | null {
    const hint = parsed.prefix && MODE[parsed.prefix][2];
    if (!parsed.text) return h("div", {}, !flat.length && hint && h("div", { class: "rx-ps-msg" }, hint), chips);
    if (flat.length) return null;
    if (!busy.size && !pool.size && (broken || limited)) return h("div", { class: "rx-ps-msg" }, failed("Couldn't search Roblox.", bad, () => type(input.value)));
    const text = busy.size ? "Searching…" : login ? "Log in to Roblox to search your own games." : parsed.text.length < MIN ? "Keep typing…" : "";
    if (text) return h("div", { class: "rx-ps-msg" }, text);
    const none = noMatch();
    if (seeAllHref(MODE[parsed.prefix ?? "#"][0], parsed.text)) none.append(h("p", {}, "Or press Enter to try Roblox's own search."));
    return none;
  }

  function render(motion = false): void {
    const t = parsed.text, out: Result[] = parsed.id ? idChoices(parsed.id) : [];
    for (const s of SOURCES) out.push(...pool.get(s) ?? []);
    if (ctx.get("search.local")) {
      if (parsed.local.pages) out.push(...matchPages(t, me, parsed.prefix === ">" && !t, ctx.get("creator.enabled")));
      if (parsed.local.bookmarks) out.push(...matchBookmarks(mine.bookmarks, t));
      if (parsed.local.viewed) out.push(...matchViewed(mine.viewed, t));
    }
    if (ctx.get("search.history") && parsed.local.history) out.push(...historyResults(mine.history, t));
    groups = buildGroups(out, moved ? order : null, parsed.prefix === ">" ? { pages: 30 } : parsed.prefix ? { [MODE[parsed.prefix][0]]: 12 } : {});
    order = groups.map((g) => g.id); flat = flatten(groups);
    const had = new Set(box.querySelectorAll<HTMLElement>(".rx-ps-row")), note = message();
    const change = () => { keep(box, [...groups.map(group), ...(note ? [note] : [])]); choose(moved ? Math.max(0, at()) : 0, moved, false); };
    if (motion) void reorder(box, change).then((whole) => { if (whole) spot(); }); else change();
    if (motion && had.size) for (const el of box.querySelectorAll<HTMLElement>(".rx-ps-row")) if (!had.has(el)) void enter(el, { from: "fade" });
    mode.textContent = parsed.prefix ? MODE[parsed.prefix][1] : "";
    status.className = `rx-ps-status${limited ? " warn" : ""}`;
    status.textContent = limited ? "Roblox is limiting requests. Wait a few seconds and keep typing." : busy.size ? "Searching…" : broken && (pool.size || flat.length) ? "Couldn't load some results." : "";
    aloud.textContent = flat.length ? `${many(flat.length, "result")}. ${flat[at()]?.title ?? ""}` : "";
  }
  /** The highlight slides to the chosen row. */
  const spot = () => { const el = drawn.get(active)?.el; light.hidden = !el?.isConnected; if (el?.isConnected) glide(light, el); };
  function choose(n: number, scroll = true, byUser = true): void {
    const r = flat[n], was = drawn.get(active)?.el;
    if (byUser && r) moved = true;
    was?.setAttribute("aria-selected", "false");
    active = r ? id(r) : "";
    const el = drawn.get(active)?.el;
    if (el) { el.setAttribute("aria-selected", "true"); input.setAttribute("aria-activedescendant", el.id); if (scroll) el.scrollIntoView({ block: "nearest" }); } else input.removeAttribute("aria-activedescendant");
    spot();
  }

  // ── searching ──
  function type(text: string): void { input.value = text; input.focus(); typed(); }
  function typed(): void {
    net.abort(); pause();
    if (viewer() !== me) { me = viewer(); Object.assign(mine, { bookmarks: [], viewed: [], history: [] }); lists(); } // signed out, or somebody else: nothing private stays
    const life = net = new AbortController(), p = parsed = parseQuery(input.value), sources = enabledSources(p, on()), key = (s: Source) => `${me} ${s} ${p.text}`;
    drawn.get(active)?.el.setAttribute("aria-selected", "false");
    pool = new Map(); busy = new Set(sources); limited = login = broken = moved = false; active = ""; order = [];
    for (const s of sources) { const hit = known.get(key(s)); if (hit) { pool.set(s, hit.found); if (Date.now() - hit.at < KEEP) busy.delete(s); } }
    list.scrollTop = 0;
    render();
    if (busy.size) pause = ctx.after(200, () => { for (const s of [...busy]) void ask(life, s, p).then((found) => {
      if (life.signal.aborted) return;
      known.set(key(s), { found, at: Date.now() }); if (known.size > 200) known.delete(known.keys().next().value!);
      pool.set(s, found);
    }, (e) => { if (life.signal.aborted) return; bad = e; if (e instanceof Limited) limited = true; else if (e instanceof NeedLogin) login = true; else broken = true; }).then(() => { if (!life.signal.aborted) { busy.delete(s); render(true); } }); });
  }
  input.addEventListener("input", typed);
  input.addEventListener("keydown", (e) => { if (e.key === "Escape" && input.value) { e.preventDefault(); e.stopPropagation(); type(""); } }); // like every search field: emptied first. The window hears it next, and closes

  // ── doing ──
  /** Gives true once it is saved. */
  const change = (what: Parameters<typeof changeHistory>[1]) => (me && viewer() === me ? saving = changeHistory(me, what).then((l) => { mine.history = l; return true; }, () => say("Couldn't save your recent searches.")) : null);
  async function forget(q: string): Promise<void> {
    const was = mine.history.find((e) => e.q === q);
    if (!was || !await change({ remove: q })) return;
    render(true);
    undoable("Search removed", () => void change({ back: was })?.then((ok) => { if (ok) render(true); }));
  }
  /** Leave the page once the search is saved, but never wait long for it. */
  const go = (url: string) => { d.close(); void Promise.race([saving, new Promise((r) => setTimeout(r, 300))]).then(() => location.assign(url)); };
  async function act(a: ActionId, r: Result): Promise<void> {
    if (a === "copyId" || a === "copyLink") {
      const text = a === "copyId" ? r.id && String(r.id) : r.href && absoluteUrl(r.href);
      if (text) await copy(text);
      return;
    }
    if (r.fill) return type(r.fill);
    if (r.run === "clearHistory") {
      const now = Date.now(); // from the press on: a search in another tab while this asks stays
      if (await confirm({ signal: d.root.signal, title: "Clear your recent searches?", confirm: "Clear", danger: true, body: "What you searched for is forgotten on this device." }) && await change({ clear: now })) { type(""); say("Recent searches cleared"); }
      return;
    }
    if (r.run) { d.close(); await send(openPage, { page: r.run }).catch(oops); return; }
    const href = actionHref(r, a);
    if (!href) return;
    if (parsed.raw && !parsed.id && ctx.get("search.history")) void change({ add: parsed.raw });
    if (a !== "newtab") return go(absoluteUrl(href));
    window.open(absoluteUrl(href), "_blank", "noopener"); say("Opened in a new tab");
  }
  function key(i: Intent): void {
    const n = at(), r = flat[n];
    if (i === "down" || i === "up") return choose(moveIndex(flat.length, n, i === "down" ? 1 : -1));
    if (i === "nextGroup" || i === "prevGroup") return choose(groupJump(groups, n, i === "nextGroup" ? 1 : -1));
    if (i === "close") return d.close();
    if (r) return void act(i, r);
    const to = i === "open" && parsed.text.length >= MIN && !parsed.id ? seeAllHref(MODE[parsed.prefix ?? "#"][0], parsed.text) : null; // nothing here: Roblox's own results
    if (to) go(absoluteUrl(to));
  }
  // what is typed here stays here: Roblox's own shortcuts must not see it
  for (const t of ["keyup", "keypress"]) d.el.addEventListener(t, (e) => e.stopPropagation());
  d.el.addEventListener("keydown", (e) => {
    e.stopPropagation();
    const r = flat[at()];
    if (e.shiftKey && e.key === "Delete") { if (r?.kind === "history") { e.preventDefault(); void forget(r.title); } return; }
    const i = keyIntent(e);
    if (e.key === "Tab" && !flat.length) return; // to Try again
    if (i && !(e.target instanceof HTMLButtonElement && i === "open")) { e.preventDefault(); key(i); }
  });
  list.addEventListener("mousedown", (e) => e.preventDefault()); // the box keeps the focus

  shown = { d, type, input };
  type(text ?? "");
  lists();
  /** Your own lists: per account, only read. An answer for an account that is gone is dropped. */
  function lists(): void {
    const uid = me, take = <T>(list: Promise<T>, put: (l: T) => void) => void list.then((l) => { if (shown?.d === d && uid === me) { put(l); render(); } }, () => {});
    if (!uid) return;
    if (ctx.get("search.history")) take(readHistory(uid), (l) => { mine.history = l; });
    if (ctx.get("search.local")) { take(bookmarkedGames(), (l) => { mine.bookmarks = l; }); take(readRecent(uid), (l) => { mine.viewed = l; }); }
  }
}
const domId = (k: string): string => k.replace(/[^\w-]/g, (c) => `_${c.charCodeAt(0)}`);
