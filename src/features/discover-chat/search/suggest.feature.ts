// Suggestions in Roblox's search box: friends, the exact username, people, experiences, communities, items, and last the way into
// Power Search. The list sits above Roblox's own rows, which move down by our height. Enter without a picked row stays Roblox's search. The code arrives when the box is pointed at or
// focused; the first request goes out when it has focus and text.
import { h, type Ctx, type Feature, type Start } from "../../../core";
import { thumb, type ThumbKind } from "../../../core/lookups";
import { ApiError, read } from "../../../core/net";
import { enter, exit, icon, mask, mount, real } from "../../../ui";
import { iPerson, iSearch } from "../../../ui/icons";
import { bannedPicture } from "../../profile/public";
import { must } from "../net";
import { findAccount } from "./exact";
import { loadFriends } from "./friends";
import { exactSug, friendMatches, type Friend, type Sug } from "./people";
import { buildSections, readSearch, searchUrl, stepSelection, type Pools, type Source } from "./rank";
import { readQuery } from "./text";

const BOX = "#navbar-search-input", WAIT = 220, ON = "rx-nsd-on";
export const feature: Feature = { on: "search.navSuggest", pages: "*", when: { hover: BOX } };

/** Least time between two requests of one kind, and the shortest text for it: Roblox allows about 12 item searches a minute. */
const SOURCES: readonly { id: Source; gap: number; min: number }[] = [{ id: "users", gap: 250, min: 2 }, { id: "games", gap: 250, min: 2 }, { id: "groups", gap: 400, min: 2 }, { id: "items", gap: 5200, min: 3 }];
const PICTURE: Record<NonNullable<Sug["thumb"]>["type"], readonly [ThumbKind, string]> = { headshot: ["users/avatar-headshot", "48x48"], game: ["games/icons", "50x50"], asset: ["assets", "75x75"], bundle: ["bundles/thumbnails", "150x150"], group: ["groups/icons", "150x150"] };
const CSS = `
.box{box-sizing:border-box;background:var(--rx-surface-0);color:var(--rx-text);border:1px solid var(--rx-line);border-radius:var(--rx-r2) var(--rx-r2) 0 0;box-shadow:var(--rx-shadow-2);padding:4px 0;max-height:min(55vh,480px,var(--most));overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.hd{padding:8px 12px 2px;font-size:12px;font-weight:600;color:var(--rx-text-muted)}
a{cursor:pointer;display:flex;align-items:center;gap:10px;min-height:44px;padding:4px 12px;color:inherit;text-decoration:none;box-sizing:border-box;transition:background-color var(--rx-dur-1) var(--rx-ease)}
a:hover{background:var(--rx-hover)}a[aria-selected=true]{background:var(--rx-press)}
.pic{flex:none;display:grid;place-items:center;width:36px;height:36px;border-radius:var(--rx-r1);background:var(--rx-surface-3) center/cover;color:var(--rx-text-muted);font-weight:600;overflow:hidden}.pic.who{border-radius:50%}
.pic>img{width:100%;height:100%;object-fit:cover}
.tx{flex:1;min-width:0}.tx>*{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.t{display:flex;align-items:center;gap:6px;font-weight:600;color:var(--rx-text-strong)}.t>:first-child{overflow:hidden;text-overflow:ellipsis;min-width:0}
.tag{flex:none;padding:0 6px;border-radius:var(--rx-r1);background:var(--rx-surface-3);color:var(--rx-text)}.tag.bad{background:var(--rx-neg-soft);color:var(--rx-neg)}
.say{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}`;
const NONE: Pools = { friends: [], exact: null, users: [], games: [], groups: [], items: [] };

let friends: Friend[] = [], asking: Promise<void> | null = null; // for the whole page, whichever search box Roblox draws
export const start: Start = (ctx) => {
  const session = crypto.randomUUID();
  ctx.style(`.${ON} .new-dropdown-menu{translate:0 var(--rx-nsd-h,0px);border-top-left-radius:0!important;border-top-right-radius:0!important;transition:translate var(--rx-dur-2) var(--rx-ease)}`);
  ctx.each(BOX, (el) => el instanceof HTMLInputElement ? attach(ctx, el, session) : undefined);
};

function attach(ctx: Ctx, input: HTMLInputElement, session: string): () => void {
  const end = new AbortController(), signal = AbortSignal.any([ctx.signal, end.signal]), wrap = input.closest<HTMLElement>(".navbar-search") ?? input.parentElement!;
  const host = h("div", { style: { position: "fixed", zIndex: "1021" } });
  wrap.append(host); // next to Roblox's own list, so its dimming of the page never covers ours
  const root = mount(host, { signal, css: CSS, closed: true }), box = h("div", { class: "box", role: "listbox", "aria-label": "Suggestions", hidden: true }), say = h("div", { class: "say", role: "status" });
  root.box.append(box, say);
  let pools = NONE, rows: Sug[] = [], at = -1, open = false, shut = false, typed: (() => void) | null = null, asked: AbortController | null = null, held: (() => void) | null = null;
  const drawn = new Map<string, HTMLAnchorElement>(), heads = new Map<string, HTMLElement>(), pictures = new Map<string, string>();
  const active = () => document.activeElement === input;

  // ── drawing: a row that stays keeps its element, so a click never lands on something that was just swapped ──
  const look = (s: Sug) => [s.key, s.title, s.sub, s.href, s.badge, s.banned].join("\n");
  function picture(s: Sug, el: HTMLElement): void {
    if (!s.thumb) return;
    const key = `${s.banned ? "banned" : s.thumb.type}:${s.thumb.id}`, put = (src: string) => el.replaceChildren(h("img", { src, alt: "" })), have = pictures.get(key); // banned has its own key: Roblox has no picture there, ours is rebuilt
    if (have) { put(have); return; }
    const [kind, size] = PICTURE[s.thumb.type];
    void (s.banned ? bannedPicture(ctx, s.id) : thumb({ signal }, kind, s.thumb.id, size)).then((src) => { if (src) { pictures.set(key, src); put(src); } }, () => {});
  }
  function row(s: Sug): HTMLAnchorElement {
    const pic = h("span", { class: `pic${s.kind === "user" ? " who" : ""}`, "aria-hidden": "true" }, s.kind === "power" ? icon(iSearch) : s.banned ? icon(iPerson, 32) : [...s.title][0]?.toUpperCase()); // Roblox has no picture of a banned account
    const el = h("a", { href: s.kind === "power" ? null : new URL(s.href, "https://www.roblox.com").href, role: "option", tabindex: -1, "aria-selected": "false" }, pic,
      h("span", { class: "tx" }, h("span", { class: "t" }, h("span", null, s.title), s.banned ? h("span", { class: "tag bad small" }, "Banned") : null, s.badge ? h("span", { class: "tag small" }, s.badge) : null), s.sub ? h("div", { class: "muted small" }, s.sub) : null));
    el.addEventListener("mousedown", (e) => e.preventDefault()); // the box keeps the focus until the click opens the page
    if (s.kind === "power") el.addEventListener("click", (e) => { if (real(e)) power(); });
    if (s.friend) mask(el, "friends");
    picture(s, pic);
    return el;
  }
  /** The last row, also when nothing was found. */
  function last(): Sug[] {
    if (!ctx.get("search.navPower") || !ctx.get("search.enabled")) return [];
    const keys = ctx.get("search.shortcut");
    return [{ key: "power", kind: "power", id: 0, title: "Open in Power Search", sub: "", score: 0, href: "", ...(keys === "off" ? {} : { badge: keys.replace(/\b[a-z]/g, (c) => c.toUpperCase()) }) }];
  }
  function power(): void {
    const text = input.value.trim();
    hide(); input.blur();
    void import("../../catalog-buying/public").then((m) => m.openSearchWith(ctx, text)).catch(async () => { (await import("../../../ui/toast.shared")).toast({ text: "Couldn't open Power Search", kind: "bad" }); });
  }
  /** While a newer text is looked up the box keeps its height, 1 s at most: Roblox's rows below stand still. */
  const hold = () => { if (!open) return; box.style.minHeight = `${box.offsetHeight}px`; held?.(); held = ctx.after(1000, free); };
  function free(): void { held?.(); held = null; box.style.minHeight = ""; if (!open) return; if (rows.length) place(); else hide(); }
  function paint(): void {
    if (shut) return;
    const on = active() && input.value.trim().length >= 2, sections = on ? buildSections(pools) : [], end = on ? last() : [], was = rows[at]?.key, keep = new Set<string>();
    rows = [...sections.flatMap((s) => s.items), ...end];
    at = was ? rows.findIndex((r) => r.key === was) : -1;
    if (!rows.length && !(held && on)) { hide(); return; }
    let next = box.firstChild;
    const put = (el: HTMLElement) => { if (el === next) next = next.nextSibling; else box.insertBefore(el, next); };
    const line = (item: Sug) => {
      const k = look(item); let el = drawn.get(k); keep.add(k);
      const fresh = !el?.isConnected;
      if (!el) drawn.set(k, el = row(item));
      put(el);
      if (fresh && open) void enter(el, { from: "fade" });
    };
    for (const s of sections) {
      let head = heads.get(s.id);
      if (!head) heads.set(s.id, head = h("div", { class: "hd", role: "presentation" }, s.label));
      put(head);
      s.items.forEach(line);
    }
    end.forEach(line);
    while (next) { const gone = next; next = next.nextSibling; gone.remove(); }
    if (drawn.size > 200) for (const k of drawn.keys()) if (!keep.has(k)) drawn.delete(k);
    mark();
    if (!open) { free(); open = true; void enter(box, { from: "up" }); }
    place(); requestAnimationFrame(place); // Roblox opens its own list in the same frame: measure again once it is there
  }
  function mark(): void { rows.forEach((s, i) => drawn.get(look(s))?.setAttribute("aria-selected", String(i === at))); }
  function select(n: number): void {
    at = n; mark();
    const s = rows[n];
    say.textContent = s ? `${s.title}${s.sub ? `, ${s.sub}` : ""}${s.banned ? ", banned" : ""}, ${n + 1} of ${rows.length}` : ""; // the box is Roblox's: it can't point at a row inside ours
    if (s) drawn.get(look(s))?.scrollIntoView({ block: "nearest" });
  }
  function hide(): void {
    if (!open) return;
    open = false; at = -1; say.textContent = "";
    wrap.classList.remove(ON);
    void exit(box, { to: "up", remove: false });
  }
  function place(): void {
    if (!open || signal.aborted) return;
    const theirs = wrap.querySelector<HTMLElement>(".new-dropdown-menu"), css = theirs && getComputedStyle(theirs), shown = !!theirs && css!.display !== "none" && theirs.getClientRects().length > 0;
    const from = (shown ? theirs : wrap).getBoundingClientRect(), top = shown ? parseFloat(css!.top) || from.top : from.bottom, width = Math.max(shown ? theirs.offsetWidth : from.width, 320);
    // in a low window: four of Roblox's lines stay in sight below ours, and two rows of ours (124 px with their heading) always do
    box.style.setProperty("--most", `${Math.max(124, Math.round(innerHeight - top - (shown ? 4 * (theirs.querySelector("li")?.offsetHeight || 40) : 0)))}px`);
    const tall = box.offsetHeight;
    Object.assign(host.style, { left: `${Math.round(from.left)}px`, top: `${Math.round(top)}px`, width: `${Math.round(width)}px` });
    wrap.style.setProperty("--rx-nsd-h", `${tall}px`);
    wrap.classList.toggle(ON, shown);
  }

  // ── asking ──
  const mine = (text: string) => { pools = { ...pools, friends: friendMatches(friends, readQuery(text).text) }; paint(); };
  function run(value: string): void {
    typed = null;
    asked?.abort(); // a newer text ends the older requests
    const q = readQuery(value), life = asked = new AbortController(), now = { signal: AbortSignal.any([signal, life.signal]) };
    pools = { ...NONE, friends: friendMatches(friends, q.text) };
    if (!q.ask) { paint(); free(); return; } // too short, or a pasted id or link: Roblox's own search handles that
    const got = (part: Partial<Pools>) => { if (!now.signal.aborted) { pools = { ...pools, ...part }; paint(); } };
    const all: Promise<void>[] = [];
    if (q.username) all.push(findAccount(now, q.username).then((a) => got({ exact: a && exactSug(a, a.banned === true) }), () => {}));
    for (const { id, gap, min } of SOURCES) if (q.text.length >= min)
      all.push(read(now, searchUrl(id, q.text, session), { maxAge: 300_000, gap, retry: false, parse: (v) => must(readSearch(id, v, q.text), "search") })
        .then((list) => got({ [id]: list }), (e: unknown) => { if (!(e instanceof ApiError) && !now.signal.aborted) console.warn("ROXTRA suggestions:", e); })); // one source that is down leaves the others
    paint();
    void Promise.all(all).then(() => { if (!now.signal.aborted) free(); });
  }
  const begin = () => {
    shut = false;
    asking ??= loadFriends(ctx).then(({ list, part }) => { friends = list; if (part) asking = null; }, () => { asking = null; }); // failed, or only a part: the next focus asks again
    void asking.then(() => { if (!signal.aborted && active() && input.value.trim()) mine(input.value); });
    if (input.value.trim().length >= 2) run(input.value);
  };
  ctx.on(input, "focus", begin, { signal });
  ctx.on(input, "input", () => { shut = false; typed?.(); asked?.abort(); hold(); at = -1; pools = NONE; /* what was found for the old text can't be picked */ mine(input.value); const v = input.value; typed = ctx.after(WAIT, () => run(v)); }, { signal });
  ctx.on(input, "blur", () => void ctx.after(120, () => { if (!active()) { typed?.(); asked?.abort(); hide(); } }), { signal });
  ctx.on(window, "resize", place, { signal, passive: true });
  // before Roblox's own handler: it only gets the keys we leave alone
  ctx.on(window, "keydown", (e) => {
    if (!e.isTrusted || e.target !== input || !open || e.isComposing) return;
    const stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (e.key === "ArrowDown") { const n = stepSelection(rows.length, at, 1); if (n >= 0) stop(); select(n); } // past the last one Roblox's rows take over
    else if (e.key === "ArrowUp" && at >= 0) { stop(); select(at - 1); }
    else if (e.key === "Enter" && rows[at]?.kind === "power") { stop(); power(); }
    else if (e.key === "Enter" && rows[at]) { stop(); const { href } = new URL(rows[at]!.href, "https://www.roblox.com"); if (e.ctrlKey || e.metaKey) window.open(href, "_blank", "noopener"); else location.assign(href); }
    else if (e.key === "Escape") { shut = true; typed?.(); hide(); }
  }, { signal, capture: true });
  if (active()) begin();
  return () => { end.abort(); typed?.(); asked?.abort(); wrap.classList.remove(ON); wrap.style.removeProperty("--rx-nsd-h"); };
}
