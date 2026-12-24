// Power Search's window: one box, the rows of every source under it, all of it by keyboard. It opens pages and copies; nothing on the Roblox account
// changes. Loaded when it is opened. What a row is: results.ts. Order, keys and actions: list.ts. Asking: sources.ts.
import { h, type Ctx } from "../../../core";
import { AGAIN, back, passes, wait } from "../../../core/again";
import { many } from "../../../core/format";
import { thumb, type ThumbKind } from "../../../core/lookups";
import { send } from "../../../core/messages";
import { viewer } from "../../../core/net";
import { button, glide, icon, mask, oops } from "../../../ui";
import { failed, noMatch, reorder } from "../../../ui/flow.shared";
import { iBolt, iCart, iCheck, iHistory, iInfo, iLink, iPeople, iPerson, iPlay, iSearch } from "../../../ui/icons";
import { copy, undoable } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { bookmarkedGames } from "../../discover-chat/public";
import { openPage } from "../../foundation/public";
import { readRecent } from "../../items/public";
import { changeHistory, historyResults, readHistory, type HistoryEntry } from "./history";
import { absoluteUrl, actionHref, actionsFor, buildGroups, flatten, groupJump, keyIntent, moveIndex, seeAllHref, type ActionId, type Group } from "./list";
import { enabledSources, MIN, parseQuery, type Prefix, type Source, type SourceSwitch } from "./query";
import { idChoices, matchBookmarks, matchPages, matchViewed, PAGES, type GroupId, type Result, type Thumb } from "./results";
import { ask, KEEP, Limited, NeedLogin } from "./sources";

const LONGEST = 100, KEPT = 300, MANY = 25;
/** ms. PAUSE: longer than between two letters of somebody who types fluently. LEAVE: saving takes a few; this is for a computer that is busy. */
const PAUSE = 240, LEAVE = 450;
/** `by`: its switch in the settings, "search.<by>". `hint`: what to type after the prefix. */
type Way = { prefix: Prefix; group: GroupId; by: SourceSwitch | "local"; name: string; hint: string };
const WAYS: Way[] = [
  { prefix: "@", group: "users", by: "users", name: "People", hint: "Enter somebody's username, or the name shown on their profile." },
  { prefix: "#", group: "games", by: "games", name: "Games", hint: "Type the name of a game." },
  { prefix: "$", group: "items", by: "items", name: "Marketplace", hint: "Type the name of an item or a bundle." },
  { prefix: "&", group: "groups", by: "groups", name: "Communities", hint: "Type the name of a community." },
  { prefix: ">", group: "pages", by: "local", name: "Pages", hint: "" },
  { prefix: "~", group: "mygames", by: "mygames", name: "My games", hint: "Type the name of a game you made, or of one of a community you own. You must be logged in to Roblox." },
  { prefix: "/", group: "docs", by: "docs", name: "Creator Docs", hint: "Type a word to search the Creator Docs." },
  { prefix: "?", group: "devforum", by: "devforum", name: "DevForum", hint: "Type a word to search the DevForum. #category narrows the search." },
];
const PICTURE: Record<Thumb["type"], ThumbKind> = { headshot: "users/avatar-headshot", game: "games/icons", asset: "assets", bundle: "bundles/thumbnails", group: "groups/icons" };
const ICON: Partial<Record<Result["kind"], string>> = { user: iPerson, game: iPlay, bookmark: iPlay, item: iCart, bundle: iCart, viewed: iCart, group: iPeople, history: iHistory, command: iBolt, doc: iInfo };
const PRIVATE: readonly GroupId[] = ["history", "bookmarks", "viewed", "mygames"];

const CSS = `
.k-wn>.k-bd{display:flex;padding:0;overflow:hidden}
.ps{display:flex;flex-direction:column;flex:1;min-width:0;min-height:0}
.top{display:flex;align-items:center;gap:var(--rx-s3);flex:none;height:56px;padding:0 var(--rx-s4);border-bottom:1px solid var(--rx-line);color:var(--rx-text-muted)}
.rx-ps-in{flex:1;min-width:0;height:100%;padding:0;border:0;background:none;font-size:16px;color:var(--rx-text-strong)}
.rx-ps-in::placeholder{color:var(--rx-text-muted);opacity:1}.rx .rx-ps-in:focus-visible{outline:none}
.rx-ps-mode{flex:none;padding:4px 10px;border-radius:var(--rx-pill);background:var(--rx-surface-3);font-size:12px;line-height:16px;font-weight:600;color:var(--rx-text-strong)}
#rx-ps-list{position:relative;flex:0 1 460px;min-height:0;padding:var(--rx-s2);overflow:hidden auto;overscroll-behavior:contain;scrollbar-width:thin;scroll-padding:var(--rx-s2)}
.grp{position:relative;padding-bottom:var(--rx-s2)}
.rx-ps-hd{display:flex;justify-content:space-between;gap:var(--rx-s3);padding:6px var(--rx-s2);font-size:12px;line-height:16px;font-weight:600;color:var(--rx-text-muted)}
.hl{position:absolute;z-index:0;border-radius:var(--rx-r2);background:var(--rx-hover);pointer-events:none}
.rx-ps-row{position:relative;z-index:1;display:flex;align-items:center;gap:var(--rx-s3);min-height:52px;padding:6px var(--rx-s2);border-radius:var(--rx-r2);cursor:pointer}
.pic{position:relative;flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:var(--rx-rp);background:var(--rx-surface-3);color:var(--rx-text-muted);overflow:hidden}
.pic.round{border-radius:50%}.pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}.pic:has(img)>.k-ic{visibility:hidden}
.tx{flex:1;min-width:0}.tx>:first-child{display:flex;align-items:center;gap:4px;min-width:0}
.rx-ps-t,.rx-ps-s{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rx-ps-t{font-weight:600;color:var(--rx-text-strong);text-decoration:none}.rx-ps-s{display:block;font-size:12px;line-height:16px;color:var(--rx-text-muted)}
.rx-ps-acts{display:none;flex:none}.rx-ps-row[aria-selected=true]>.rx-ps-acts{display:flex}.rx-ps-acts .k-btn{padding:0 var(--rx-s2);font-size:12px}
.end{display:grid;justify-items:start;gap:var(--rx-s3);padding:var(--rx-s3) var(--rx-s2)}.end>.k-em{justify-self:stretch;padding-block:var(--rx-s4)}
.chips{display:flex;flex-wrap:wrap;gap:var(--rx-s2)}
.foot{display:flex;justify-content:space-between;gap:var(--rx-s4);flex:none;min-height:36px;padding:10px var(--rx-s4);border-top:1px solid var(--rx-line);font-size:12px;line-height:16px;color:var(--rx-text-muted)}
.rx-ps-status{margin-left:auto;text-align:right}.rx-ps-status[data-warn]{font-weight:600;color:var(--rx-text-strong)}
@media(max-width:640px){.keys{display:none}.rx-ps-acts:not(.keep){display:none!important}}`;

/** Answers of this page, by account, source and text. The oldest go first. */
const kept = new Map<string, { at: number; rows: Result[] }>();
function keep(key: string, rows: Result[]): void {
  kept.delete(key); kept.set(key, { at: Date.now(), rows });
  for (const old of kept.keys()) { if (kept.size <= KEPT) break; kept.delete(old); }
}
/** `box` holds exactly these, in this order. From the last to the first: one that stands before its right neighbour already is not touched. */
function arrange(box: HTMLElement, order: HTMLElement[]): void {
  const stay = new Set<Element>(order);
  for (const el of Array.from(box.children)) if (!stay.has(el)) el.remove();
  let right: Element | null = null;
  for (const el of [...order].reverse()) {
    if (el.parentElement !== box || el.nextElementSibling !== right) box.insertBefore(el, right);
    right = el;
  }
}
const keyOf = (r: Result) => `${r.group}|${r.key}`;

let current: { show(text?: string): void } | null = null;
/** Already open: a given text replaces what is typed. */
export function open(ctx: Ctx, text?: string): void {
  if (ctx.signal.aborted || !ctx.get("search.enabled")) return;
  if (current) current.show(text); else current = make(ctx, text ?? "");
}

function make(ctx: Ctx, first: string): { show(text?: string): void } {
  type Mine = { bookmarks: Awaited<ReturnType<typeof bookmarkedGames>> | null; viewed: Awaited<ReturnType<typeof readRecent>> | null; history: HistoryEntry[] | null };
  const none = (): Mine => ({ bookmarks: null, viewed: null, history: null }), gone = new AbortController();
  let me = viewer(), mine = none(), q = parseQuery(""), asked: Source[] = [], job = new AbortController(), tries = 0;
  const rows = new Map<Source, Result[]>(), errors = new Map<Source, unknown>(), busy = new Set<Source>();
  let groups: Group[] = [], flat: Result[] = [], chosen = "", frozen: GroupId[] | null = null; // frozen: the user has moved, so the order of the groups stays
  let tail: { key: string; el: HTMLElement } | null = null, note = "", ids = 0, pointer = "";
  const timers = new Map<string, () => void>();
  /** One of each name: a new one takes the place of the old. */
  const later = (name: string, ms: number, run: () => void) => { timers.get(name)?.(); timers.set(name, ctx.after(ms, () => { timers.delete(name); if (!gone.signal.aborted) run(); })); };
  const drop = (name: string) => { timers.get(name)?.(); timers.delete(name); };
  const on = (by: Way["by"] | "history") => ctx.get(`search.${by}`);

  // ── what is on the screen ──
  const input = h("input", { class: "rx-ps-in", type: "text", role: "combobox", "aria-label": "Search Roblox", "aria-controls": "rx-ps-list", "aria-expanded": "true", "aria-autocomplete": "list", "aria-haspopup": "listbox", placeholder: "Search Roblox", maxlength: LONGEST, autocomplete: "off", autocapitalize: "off", spellcheck: "false", autofocus: true, onInput: () => typed() });
  const mode = h("span", { class: "rx-ps-mode" }), status = h("span", { class: "rx-ps-status", role: "status" }), told = h("p", { class: "sr", role: "status" }), hl = h("div", { class: "hl", "aria-hidden": "true" });
  const list = h("div", { id: "rx-ps-list", role: "listbox", "aria-label": "Results", tabindex: -1, onPointermove: (e: PointerEvent) => {
    const at = `${e.clientX} ${e.clientY}`, was = pointer; pointer = at;
    if (!was || was === at) return; // the list moved under a resting pointer
    const el = (e.target as Element).closest(".rx-ps-row"), key = [...drawn].find(([, d]) => d.el === el)?.[0];
    if (key && key !== chosen) pick(key);
  } });
  const box = h("div", { class: "ps", onMousedown: (e: MouseEvent) => { if (e.target !== input) e.preventDefault(); } }, // the focus stays in the box
    h("div", { class: "top" }, icon(iSearch), input, mode), list,
    h("div", { class: "foot" }, h("span", { class: "keys", "aria-hidden": "true" }, "↑ ↓ to move · Enter to open · Tab for the next group · Esc to close"), status), told);

  // ── rows ──
  const drawn = new Map<string, { el: HTMLElement; as: string }>(), parts = new Map<GroupId, { el: HTMLElement; all: HTMLAnchorElement }>();
  function draw1(r: Result): HTMLElement {
    const pic = h("span", { class: r.thumb?.type === "headshot" ? "pic round" : "pic", "aria-hidden": "true" }, icon(ICON[r.kind] ?? iLink));
    if (r.thumb) void thumb({ signal: gone.signal }, PICTURE[r.thumb.type], r.thumb.id).then((src) => { if (src) pic.append(h("img", { src, alt: "" })); }, () => {}); // the icon stays
    const words = h("span", { class: "tx" }, h("span", null, r.href ? h("a", { class: "rx-ps-t", href: r.href, rel: "noopener", tabindex: -1 }, r.title) : h("span", { class: "rx-ps-t" }, r.title), r.badge ? h("span", { role: "img", "aria-label": r.badge, title: r.badge }, icon(iCheck, 16)) : null), r.sub ? h("span", { class: "rx-ps-s" }, r.sub) : null);
    if (PRIVATE.includes(r.group)) { mask(pic, "roxtra"); mask(words, "roxtra"); }
    const act = (label: string, tip: string, onPress: (e: MouseEvent) => unknown) => { const { el } = button({ label, kind: "quiet", size: "s", onPress }); el.setAttribute("tabindex", "-1"); if (tip) el.setAttribute("title", tip); return el; };
    const acts: HTMLElement[] = [];
    if (r.group === "history") acts.push(act("Remove", "Shift+Delete", () => remove(r)));
    else for (const { id, label, key = "" } of actionsFor(r)) if (id !== "open") acts.push(act(label, key, (e) => go(r, id, e.ctrlKey || e.metaKey))); // the row itself opens
    return h("div", { class: "rx-ps-row", id: `rx-ps-o${ids++}`, role: "option", "aria-selected": "false", onClick: (e: MouseEvent) => {
      const tab = e.ctrlKey || e.metaKey;
      if (viewer() === me && (tab || e.shiftKey) && (e.target as Element).closest("a")) { void save(); if (tab) say("Opened in a new tab."); return; } // the browser opens it
      e.preventDefault(); void go(r, tab ? "newtab" : "open");
    }, onAuxclick: (e: MouseEvent) => { if (e.button !== 1 || !(e.target as Element).closest("a")) return; if (viewer() === me) void save(); else { e.preventDefault(); typed(); } } },
    pic, words, h("span", { class: r.group === "history" ? "rx-ps-acts keep" : "rx-ps-acts", onClick: (e: Event) => e.stopPropagation() }, ...acts));
  }
  /** The element of a row that says and does the same as before stays; any other is made anew, so an old one can't open what was right before. */
  function rowOf(r: Result): HTMLElement {
    const key = keyOf(r), as = JSON.stringify({ ...r, score: 0 }), old = drawn.get(key);
    if (old?.as === as) return old.el;
    const el = draw1(r); drawn.set(key, { el, as });
    return el;
  }
  function partOf(g: Group): { el: HTMLElement; all: HTMLAnchorElement } {
    const have = parts.get(g.id); if (have) return have;
    const id = `rx-ps-g-${g.id}`, all = h("a", { tabindex: -1 }, "See all"), made = { el: h("div", { class: "grp", role: "group", "aria-labelledby": id }, h("div", { class: "rx-ps-hd" }, h("span", { id }, g.label), all)), all };
    parts.set(g.id, made);
    return made;
  }
  function mark(scroll = false): void {
    const at = flat.findIndex((r) => keyOf(r) === chosen), el = drawn.get(chosen)?.el;
    for (const [key, d] of drawn) d.el.setAttribute("aria-selected", String(key === chosen));
    const part = el?.parentElement;
    if (at < 0 || !el || !part) { input.removeAttribute("aria-activedescendant"); hl.remove(); hl.style.width = ""; return; }
    input.setAttribute("aria-activedescendant", el.id);
    const from = hl.parentElement;
    if (from !== part) { // into the other group, but still where it was: it slides from there
      if (from?.isConnected) hl.style.top = `${hl.offsetTop + from.offsetTop - part.offsetTop}px`; else hl.style.width = "";
      part.append(hl);
    }
    glide(hl, el);
    if (scroll) { if (at === 0) list.scrollTop = 0; else el.scrollIntoView({ block: "nearest" }); }
  }
  /** The user moved. */
  function pick(key: string, scroll = false): void { chosen = key; frozen = groups.map((g) => g.id); mark(scroll); tell(); }

  // ── the words under and around the rows ──
  const say = (text: string) => { note = text; words(); later("note", 5000, () => { note = ""; words(); }); };
  function words(): void {
    const limited = [...errors.values()].some((e) => e instanceof Limited), lost = [...errors].filter(([, e]) => !(e instanceof NeedLogin)).map(([s]) => WAYS.find((w) => w.by === (s === "exact" ? "users" : s))?.name ?? "");
    status.textContent = note || (limited ? "Roblox is limiting requests. Give it a moment." : busy.size ? "Searching…" : lost.length ? `Couldn't search ${[...new Set(lost)].join(", ")}.` : "");
    if (!note && limited) status.setAttribute("data-warn", ""); else status.removeAttribute("data-warn");
  }
  const tell = () => later("tell", 700, () => {
    const r = flat.find((x) => keyOf(x) === chosen);
    if (!busy.size) told.textContent = r ? `${many(flat.length, "result")}. ${r.title} is selected.` : tail?.key.startsWith("none") ? "No results." : ""; // a lost answer is not "none"
  });
  const msg = (text: string) => h("p", { class: "rx-ps-msg" }, text);
  function chips(): HTMLElement {
    return h("div", { class: "chips" }, ...WAYS.filter((w) => on(w.by)).map((w) => button({ label: w.prefix + (/^(Market|Creator|Dev)/.test(w.name) ? w.name : w.name.toLowerCase()), size: "s", onPress: () => put(w.prefix) }).el));
  }
  /** Without the error `failed` has only its button: draw() asks again by itself, and only for what may pass. A press asks for everything. */
  const missed = (what: string) => failed(what, null, () => { tries = 0; again([...errors.keys()]); input.focus(); });
  /** What stands under the rows: a key, so that the same thing stays, and how to make it. */
  function under(): [key: string, make: () => HTMLElement[]] | null {
    const way = WAYS.find((w) => w.prefix === q.prefix), off = !q.id && (q.network.length ? !asked.length : !!way && !on(way.by)), open = WAYS.filter((w) => on(w.by)).map((w) => w.prefix).join("");
    const errs = [...errors.values()], bad = errs.some((e) => !(e instanceof NeedLogin)), slow = errs.some((e) => e instanceof Limited);
    if (off && (way || !flat.length)) return [`off ${q.prefix} ${open}`, () => [msg(way ? `${way.name}: this search is switched off in the ROXTRA settings.` : "Searching Roblox is switched off in the ROXTRA settings."), ...(q.text ? [] : [chips()])]];
    if (!q.text) return q.prefix === ">" ? null : [`start ${q.prefix} ${open}`, () => [msg(way?.hint ?? "Type to search, or start with one of these:"), chips()]];
    if (errs.some((e) => e instanceof NeedLogin)) return ["login", () => [msg("Log in to Roblox first, so that ROXTRA knows whose games to look through.")]];
    if (bad && !busy.size && asked.every((s) => errors.has(s) && !rows.has(s))) return [`failed ${slow}`, () => [missed(slow ? "Roblox is limiting requests. Wait a little, then try again." : "Couldn't get any results from Roblox.")]];
    if (flat.length) return null;
    if (busy.size) return ["busy", () => [msg("Searching…")]];
    if (bad) return [`part ${slow}`, () => [missed("Nothing found yet, but not everything could be searched.")]];
    if (q.prefix !== ">" && q.text.length < MIN) return ["short", () => [msg(`Type at least ${MIN} letters.`)]];
    return [`none ${!!elsewhere()}`, () => [noMatch(), ...(elsewhere() ? [msg("Enter opens Roblox's own results.")] : [])]];
  }
  /** Roblox's own results for the text. */
  const elsewhere = () => (q.id || q.text.length < MIN ? null : seeAllHref(WAYS.find((w) => w.prefix === q.prefix)?.group ?? "games", q.text));

  function found(): Result[] {
    const { bookmarks, history, pages, viewed } = q.local, local = on("local");
    return [
      ...(q.id ? idChoices(q.id) : []), ...asked.flatMap((s) => rows.get(s) ?? []),
      // the settings promise "> clear" at any time
      ...(pages ? matchPages(q.text, me, !q.text, ctx.get("creator.enabled")).filter((r) => local || (q.prefix === ">" && r.run === "clearHistory")) : []),
      ...(local && bookmarks ? matchBookmarks(mine.bookmarks ?? [], q.text) : []), ...(local && viewed ? matchViewed(mine.viewed ?? [], q.text) : []),
      ...(history && on("history") ? historyResults(mine.history ?? [], q.text) : []),
    ];
  }
  function draw(): void {
    if (gone.signal.aborted) return;
    if (viewer() !== me) { typed(); return; } // somebody else is signed in: nothing of the one before may be drawn
    const way = WAYS.find((w) => w.prefix === q.prefix);
    groups = buildGroups(found(), frozen, way ? { [way.group]: way.group === "pages" ? PAGES.length : MANY } : {});
    flat = flatten(groups);
    if (frozen) frozen = groups.map((g) => g.id);
    if (!frozen || !flat.some((r) => keyOf(r) === chosen)) chosen = flat[0] ? keyOf(flat[0]) : "";
    const next = under();
    if (tail?.key !== next?.[0]) {
      if (tail?.el.matches(":focus-within")) input.focus(); // its button goes
      tail = next && { key: next[0], el: h("div", { class: "end" }, ...next[1]()) };
    }
    void reorder(list, () => {
      const old = new Set(list.children), here = groups.map((g) => {
        const part = partOf(g), all = q.id ? null : seeAllHref(g.id, q.text), want = () => [part.el.children[0] as HTMLElement, ...g.items.map(rowOf), ...(hl.parentElement === part.el ? [hl] : [])];
        if (all) part.all.setAttribute("href", all); part.all.hidden = !all;
        if (!old.has(part.el)) arrange(part.el, want());
        return { el: part.el, want };
      });
      arrange(list, [...here.map((p) => p.el), ...(tail ? [tail.el] : [])]);
      for (const p of here) if (old.has(p.el)) void reorder(p.el, () => arrange(p.el, p.want())); // each measures only what moves inside it
    });
    const live = new Set(flat.map(keyOf));
    for (const key of drawn.keys()) if (!live.has(key)) drawn.delete(key);
    mode.textContent = way?.name ?? ""; mode.hidden = !way;
    mark(); words(); tell();
    const lost = passing();
    if (!busy.size && lost.length && tries < AGAIN.length && !timers.has("again")) later("again", AGAIN[tries++] ?? 0, () => again(passing()));
  }

  // ── searching ──
  /** What was lost for a reason that may be over soon. */
  const passing = () => [...errors].filter(([, e]) => !(e instanceof NeedLogin) && passes(e)).map(([s]) => s);
  const again = (which: Source[]) => { if (busy.size || !which.length) return; drop("again"); ask1(which); draw(); };
  function typed(): void {
    job.abort(); job = new AbortController(); drop("send"); drop("again"); drop("note");
    if (viewer() !== me) { me = viewer(); load(); }
    q = parseQuery(input.value); frozen = null; tries = 0; note = "";
    rows.clear(); errors.clear(); busy.clear();
    asked = enabledSources(q, { users: on("users"), games: on("games"), items: on("items"), groups: on("groups"), mygames: on("mygames"), docs: on("docs"), devforum: on("devforum") });
    const old = asked.filter((s) => { const have = kept.get(`${me}|${s}|${q.text}`); if (have) rows.set(s, have.rows); return !have || Date.now() - have.at > KEEP; });
    for (const s of old) busy.add(s);
    if (old.length) later("send", PAUSE, () => ask1(old));
    draw(); list.scrollTop = 0;
  }
  function ask1(which: Source[]): void {
    if (viewer() !== me) { typed(); return; }
    const { signal } = job, p = q;
    for (const s of which) {
      busy.add(s); errors.delete(s);
      const end = (run: () => void) => { if (signal.aborted) return; if (viewer() !== me) { typed(); return; } run(); busy.delete(s); draw(); };
      ask({ signal }, s, p).then((r) => end(() => { keep(`${me}|${s}|${p.text}`, r); rows.set(s, r); }), (e: unknown) => end(() => errors.set(s, e)));
    }
  }
  /** The lists of this device, once for each account. One that can't be read is left out. */
  function load(): void {
    const who = me, m = mine = none();
    if (!who) return;
    const take = <K extends keyof Mine>(k: K, read: Promise<Mine[K]>) => void read.then((v) => { if (m === mine && viewer() === who && m[k] === null) { m[k] = v; draw(); } }, () => {}); // not null: changed here meanwhile, which is newer
    take("bookmarks", bookmarkedGames()); take("viewed", readRecent(who)); take("history", readHistory(who));
  }
  const put = (text: string) => { input.value = text; typed(); input.focus(); };

  // ── doing ──
  async function change(what: Parameters<typeof changeHistory>[1]): Promise<void> {
    const m = mine; if (!me || viewer() !== me) throw new Error("Somebody else is signed in.");
    m.history = await changeHistory(me, what);
  }
  /** What was typed, as a recent search. */
  const save = async () => { if (on("history") && me && q.text && !q.id) await change({ add: q.raw }).catch(() => {}); };
  async function leave(href: string, tab: boolean): Promise<void> {
    const saved = save(), url = absoluteUrl(href);
    if (tab) { window.open(url, "_blank", "noopener"); say("Opened in a new tab."); return; }
    dialog.close(); // now: it shows that the press worked, a second one can't start it again, and Back finds the page without it
    await Promise.race([saved, wait(LEAVE)]);
    location.assign(url);
  }
  async function go(r: Result, id: ActionId, held = false): Promise<void> {
    if (viewer() !== me) { typed(); return; }
    if (id === "copyId") { if (r.id) await copy(String(r.id)); return; }
    if (id === "copyLink") { if (r.href) await copy(absoluteUrl(r.href)); return; }
    if (r.fill !== undefined) { put(r.fill); return; }
    switch (r.run) {
      case "clearHistory": return clear();
      case "options": case "playtime": return ours(r.run);
    }
    const to = actionHref(r, id);
    if (to) await leave(to, held || id === "newtab");
  }
  /** A page of the extension: only its worker can open one. */
  async function ours(page: "options" | "playtime"): Promise<void> {
    void save(); dialog.close();
    try { await send(openPage, { page }); } catch (e) { oops(e); }
  }
  async function remove(r: Result): Promise<void> {
    const m = mine, entry = m.history?.find((e) => e.q === r.fill);
    if (!entry) return;
    try { await change({ remove: entry.q }); } catch { say("Couldn't remove it. Try again."); return; }
    draw();
    undoable("Taken off your recent searches", () => void (m === mine ? change({ back: entry }) : Promise.reject(new Error("Somebody else is signed in."))).then(draw, oops));
  }
  async function clear(): Promise<void> {
    const m = mine, at = Math.max(Date.now(), ...(m.history ?? []).map((e) => e.at)); // later when the clock was ahead while one was saved; a search made in another tab while the question stands is newer: it stays
    if (!await confirm({ title: "Clear all recent searches?", body: "They can't be brought back.", confirm: "Clear", danger: true, signal: gone.signal })) return;
    if (m !== mine) return;
    try { await change({ clear: at }); } catch { say("Couldn't clear your recent searches. Try again."); return; }
    if (m === mine && !gone.signal.aborted) { put(""); say("Recent searches cleared."); }
  }

  // ── keys: on the window and first, so Roblox's page gets neither the press nor the release ──
  const keys = new AbortController(); let down = false;
  const key = (e: KeyboardEvent) => {
    if (gone.signal.aborted) { // the rest of the press that closed it: held down, Enter would press the button that has the focus again
      const other = e.type === "keydown" && !e.repeat;
      if (!other) { e.preventDefault(); e.stopImmediatePropagation(); }
      if (other || e.type === "keyup") keys.abort();
      return;
    }
    if (e.type !== "keypress") down = e.type === "keydown";
    const path = e.composedPath();
    if (!path.includes(dialog.el)) return;
    e.stopImmediatePropagation();
    if (e.type !== "keydown" || e.isComposing) return; // Escape too belongs to the input method then
    const inBox = path[0] === input, intent = keyIntent(e), r = flat.find((x) => keyOf(x) === chosen);
    if (e.repeat && (e.key === "Enter" || (e.key === " " && !inBox))) { e.preventDefault(); return; } // the key that opened the window is still down
    if (r?.group === "history" && e.shiftKey && e.key === "Delete") { e.preventDefault(); void remove(r); return; }
    if (!intent) return;
    if (intent === "close") { e.preventDefault(); if (input.value) put(""); else dialog.close(); return; }
    if (intent === "open" || intent === "newtab") {
      if (!inBox) return; // the button's own
      e.preventDefault();
      const to = r ? null : elsewhere();
      if (r) void go(r, intent); else if (to) void leave(to, intent === "newtab");
      return;
    }
    if (intent === "down" || intent === "up" || intent === "nextGroup" || intent === "prevGroup") {
      if (!flat.length) return;
      e.preventDefault();
      const byRow = intent === "down" || intent === "up", dir = intent === "down" || intent === "nextGroup" ? 1 : -1;
      const retry = byRow || !tail?.key.startsWith("failed") ? null : tail.el.querySelector("button"), onRetry = !!retry && path[0] === retry; // "Try again" is one more stop, after the last group
      const at = onRetry ? (dir === 1 ? flat.length : 0) : flat.findIndex((x) => keyOf(x) === chosen), next = byRow ? moveIndex(flat.length, at, dir) : groupJump(groups, at, dir);
      if (retry && !onRetry && (dir === 1 ? next <= at : next >= at)) { retry.focus(); return; } // the jump would go round
      const to = flat[next];
      if (to) pick(keyOf(to), true);
      input.focus();
      return;
    }
    if (r && actionsFor(r).some((a) => a.id === intent)) { e.preventDefault(); void go(r, intent); }
  };

  const dialog = openDialog({ title: "Power Search", body: box, at: "top", size: "l", css: CSS, signal: ctx.signal, onClose: () => { gone.abort(); job.abort(); if (!down) keys.abort(); for (const stop of timers.values()) stop(); timers.clear(); current = null; } });
  for (const type of ["keydown", "keypress", "keyup"] as const) window.addEventListener(type, key, { capture: true, signal: keys.signal });
  back(() => { again(passing()); return true; }, gone.signal, 15_000);
  input.value = first.slice(0, LONGEST);
  load(); typed(); input.focus();
  return { show(text) { if (text !== undefined) { input.value = text.slice(0, LONGEST); typed(); } input.focus(); input.select(); } };
}
