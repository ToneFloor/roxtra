// The private servers of one game: what Roblox lists for you, with pins, hiding, quick tools for your own, and saved invite links.
import { h, hides, type Child, type Ctx } from "../../../core";
import { passes } from "../../../core/again";
import { date, number, robux } from "../../../core/format";
import { id as realId, rows as entries, thumb } from "../../../core/lookups";
import { read, viewer } from "../../../core/net";
import { button, iconButton, mask, use } from "../../../ui";
import { avatar, badge, disclosure, emptyState, failed, skeleton } from "../../../ui/flow.shared";
import { openMenu } from "../../../ui/float.shared";
import { textField, toggle } from "../../../ui/forms.shared";
import type { MenuItem } from "../../../ui/api";
import { iClose, iLink, iMore, iPin } from "../../../ui/icons";
import { copy, toast, undoable } from "../../../ui/toast.shared";
import { arrange, plain } from "../game/card";
import { privateJoinUrl } from "../game/model.shared";
import { changeSaved, gameName, readSaved, SAVED, watchSaved, type ServerStore } from "../game/store.shared";
import { join } from "../public";
import { canRegenerate, seenServer } from "./details";
import { change, copyInvite } from "./io";
import { serversOf } from "./lists";
import { normalizePs, psUrl, renewalLine, type Change } from "./model";
import { addLink, arrangePrivate, LINK_CAP, linksFor, normalizePrivate, openPrivate, PRIVATE_CAP, removeLink, toggleHide, togglePin, type PrivateState, type PrivRow, type SavedLink } from "./saved";

/** Four and "+99" fit the narrowest card beside its buttons; the settings promise five at most. 24 px: sharp from Roblox's smallest picture, 48. */
const FACES = 4, FACE = 24;
/** The renewal line keeps two lines: price and date need them in a narrow card, and a shorter text must not move the rows below. */
const CSS = `.ps-nm{display:flex;align-items:center;gap:8px;min-width:0}.ps-nm>b{flex:0 1 auto}.ps-nm>.k-bg{flex:none}.ps-nm:has(.k-bg+.k-bg){flex-wrap:wrap;gap:4px 8px}
.ps-form{display:grid;gap:8px;margin-top:8px;max-width:480px;justify-items:start}.ps-form>:not(button){width:100%}
.rx-renew{font-size:12px;line-height:16px;min-height:32px;overflow-wrap:anywhere}
.rx-psq{display:grid;width:max-content;max-width:100%;margin-top:4px}.rx-psq.ps-wait{visibility:hidden}
.rx-psf{display:flex;align-items:center;gap:4px;min-height:${FACE}px;margin-top:8px;font-size:12px;line-height:16px}`;

/** Throws when it is not about server `id`. `billed` is for the renewal line only: null when Roblox left out a part of it, and the rest of the row still works. */
function understand(raw: unknown, id: string) {
  const about = seenServer(raw, id);
  if (!about) throw new Error("Not an answer about this server");
  return { ...about, billed: normalizePs(raw) };
}
type Answer = ReturnType<typeof understand>;
/** `asks` numbers the readings, `from` is the one `seen` is from: only a later one may write. `looks`: only the newest look is repeated. `tried`: a reading is over, whatever came of it. `refused`: Roblox once gave a clear no. */
type Yours = { seen: Answer | null; from: number; tried: boolean; refused: boolean; asks: number; looks: number; changing: boolean };
/** A change the user pressed for. */
type Wish = Extract<Change, { kind: "active" | "friends" | "link" }>;
type Row = { key: string; el: HTMLElement; server: PrivRow; /** Everything that can change without a new row. */ fill(): void; off(): void };

export function block(ctx: Ctx, store: ServerStore): { el: HTMLElement; refresh(): void } {
  use(CSS);
  const { placeId } = store, me = viewer(), gone = () => ctx.signal.aborted;
  let rows: PrivRow[] = [], saved = normalizePrivate(undefined), showHidden = false, busy = false, loaded = false, complete = true, note = "";
  const isMine = (r: PrivRow) => !!me && r.ownerId === me;
  const bad = (text: string) => { if (!gone()) toast({ text, kind: "bad" }); };

  // ── what this device remembers ──
  /** Works on what is stored at that moment. Resolves "" or why nothing was changed. */
  async function remember(edit: (now: PrivateState) => PrivateState, unreadable: string): Promise<string> {
    if (!me) return "Log in to Roblox to save this";
    let why = "Couldn't save. Nothing was changed.";
    const told = <A, B>(run: (a: A) => B, text?: string) => (a: A): B => { try { return run(a); } catch (e) { why = text ?? (e as Error).message; throw e; } };
    try { await changeSaved(me, SAVED.private, told(openPrivate, unreadable), told(edit)); return ""; } catch { return why; }
  }
  /** Says what it should be, not "the other way round": a second press or another tab can't undo it. */
  const mark = (id: string, what: "pinned" | "hidden", yes: boolean) => (now: PrivateState): PrivateState => {
    if (now[what].includes(id) === yes) return now;
    if (yes && now[what].length >= PRIVATE_CAP) throw new Error(`At most ${PRIVATE_CAP} ${what} servers. ${what === "pinned" ? "Unpin" : "Unhide"} one first.`);
    return (what === "pinned" ? togglePin : toggleHide)(now, id);
  };
  const noServers = "Your saved private servers can't be read, so nothing was changed", noLinks = "Your saved links can't be read, so nothing was changed";
  const put = (...what: Parameters<typeof mark>) => void remember(mark(...what), noServers).then((why) => { if (why) bad(why); });
  /** Gone at once, and the message has the way back. `text` names nothing: names are covered in streamer mode. `was`: how it was stored before. */
  async function take(text: string, unreadable: string, edit: (now: PrivateState) => PrivateState, undo: (now: PrivateState, was: PrivateState) => PrivateState): Promise<void> {
    let was!: PrivateState;
    const why = await remember((now) => edit(was = now), unreadable);
    if (why) return bad(why);
    undoable(text, () => void remember((now) => undo(now, was), unreadable).then((no) => { if (no) bad(no); }));
  }
  const insert = <T>(list: readonly T[], at: number, x: T): T[] => [...list.slice(0, at), x, ...list.slice(at)];
  const hide = (id: string) => take("Server hidden", noServers, mark(id, "hidden", true), (now, was) => {
    const next = mark(id, "hidden", false)(now), at = was.pinned.indexOf(id); // hiding took its pin
    return next === now || at < 0 ? next : { ...next, pinned: insert(next.pinned, at, id) };
  });

  // ── what Roblox says about your own servers ──
  const yours = new Map<string, Yours>();
  const about = (id: string): Yours => { let y = yours.get(id); if (!y) yours.set(id, y = { seen: null, from: 0, tried: false, refused: false, asks: 0, looks: 0, changing: false }); return y; };
  /** One row as it is known now, or all of them. */
  const refill = (only?: string) => { if (!gone()) for (const [id, r] of drawn) if (!only || id === only) r.fill(); };
  /** One reading. Rejects when nothing usable came; what was known before stays then. */
  async function ask(id: string, fresh = true): Promise<Answer> {
    const y = about(id), turn = ++y.asks, newest = () => !gone() && turn === y.asks;
    try {
      const seen = await read(ctx, psUrl(Number(id)), { parse: (raw) => understand(raw, id), private: true, retry: false, ...(fresh ? { fresh } : {}) });
      if (turn > y.from) { y.seen = seen; y.from = turn; } // also when a newer one is on its way: that one may fail
      return seen;
    } catch (e) {
      if (newest() && !passes(e)) y.refused = true; // for good: room that went must not come back empty at the next try
      throw e;
    } finally { if (newest()) y.tried = true; refill(id); }
  }
  /** A reading for the row, asked again when it gets lost, unless another one that began later came through. */
  function look(id: string, fresh = true): void {
    const y = about(id), turn = ++y.looks, since = y.asks;
    void ctx.again(async () => {
      if (turn !== y.looks || y.from > since) return;
      const now = fresh;
      fresh = true;
      await ask(id, now);
    });
  }
  /** Resolves only when Roblox made the change. Else it rejects, and the user was told why. */
  async function submit(wish: Wish, server: string): Promise<void> {
    const y = about(server);
    let done = false;
    if (y.changing) bad("This server is still being changed. Try again in a moment.");
    else {
      y.changing = true; refill(server);
      try { done = await settle(wish, server); } finally { y.changing = false; refill(server); }
    }
    if (!done) throw new Error("Not changed");
  }
  async function settle(wish: Wish, id: string): Promise<boolean> {
    const now = await ask(id).catch(() => null);
    if (gone() || !me) return false;
    if (!now) { bad("Couldn't read this server, so nothing was changed."); return false; }
    if (wish.kind !== "active" && !canRegenerate(now.d)) { bad("This server is off or expired, so nothing was changed."); return false; }
    const { state, text, server } = await change(ctx, wish.kind === "link" ? "servers.psRegen" : "servers.psQuick", now.ps, wish, me, async () => (await ask(id)).ps), done = state === "done";
    if (gone()) return done;
    if (text) toast({ text, kind: done ? "good" : "bad" });
    const y = about(id);
    if (done) {
      const base = y.seen ?? now, d = { ...base.d };
      if (wish.kind === "active") d.active = server ? server.active : wish.on;
      if (wish.kind === "friends") d.friendsAllowed = server ? server.friendsAllowed : wish.on;
      y.seen = { ...base, d };
    }
    if (done || state === "unknown") { y.from = y.asks; look(id); } // a reading that began before the end of the change can no longer write
    return done;
  }

  let friends: number[] | null = null, friendsAsked = false, friendsRefused = false;
  /** Once for all rows. */
  function askFriends(): void {
    if (friendsAsked) return;
    friendsAsked = true;
    void ctx.again(async () => {
      const got = await read(ctx, `https://friends.roblox.com/v1/users/${me}/friends`, { parse: (raw) => entries(raw).flatMap((r) => realId(r["id"]) ?? []), private: true, maxAge: 300_000 })
        .catch((e) => { if (!passes(e)) { friendsRefused = true; refill(); } throw e; });
      friends = got;
      refill();
    });
  }
  /** Without a letter: whose picture it is stays unsaid. */
  const face = (src?: string) => { const el = avatar({ name: "", size: FACE, ...(src ? { src } : {}) }); el.firstChild?.remove(); return el; };
  async function portrait(id: number, place: HTMLElement): Promise<void> {
    const src = await thumb(ctx, "users/avatar-headshot", id, "48x48").catch(() => null);
    if (gone() || !src) return;
    place.replaceWith(face(src));
  }
  function faces(ids: readonly number[]): HTMLElement[] {
    const places = ids.slice(0, FACES).map(() => face()), rest = ids.length - places.length;
    places.forEach((place, i) => void portrait(ids[i]!, place));
    return [...places, ...(rest ? [h("span", { class: "muted num" }, `+${number(rest)}`)] : [])];
  }

  // ── rows ──
  const drawn = new Map<string, Row>();
  function ownItems(id: string): MenuItem[] {
    const { seen, changing } = about(id), items: MenuItem[] = [];
    items.push({ label: "Copy invite link", icon: iLink, onPress() { void copyInvite(ctx, ask(id).then(({ d }) => d)); } });
    if (seen && canRegenerate(seen.d) && ctx.get("servers.psRegen")) {
      const renew = () => { submit({ kind: "link" }, id).catch(() => { /* a toast said why */ }); };
      items.push({ label: "New invite link", danger: true, disabled: changing, onPress: renew });
    }
    return items;
  }
  function renewal(id: string): string {
    const { seen, tried, changing } = about(id), ps = seen?.billed;
    if (changing) return "Changing this server…";
    if (!ps) return tried ? "Couldn't read the renewal" : "Reading the renewal…";
    const { price } = ps.sub, line = renewalLine(ps, ctx.get("ui.dateFormat"));
    return price === 0 ? line : `${Number.isNaN(price) ? "Price unknown" : `${robux(price)} a month`} · ${line}`;
  }
  /** What only your own rows have. The room of the switches and pictures is there while an answer can still come, so nothing is pushed later. */
  function ownParts(id: string): { els: HTMLElement[]; fill(hidden: boolean): void } {
    const line = mask(h("div", { class: "rx-renew muted" }), "robux");
    let waiting: "active" | "friends" | null = null, hiddenNow = false, pictured: number[] | null = null;
    const quick = (kind: "active" | "friends", label: string) => toggle({ label, onChange(on) {
      waiting = kind;
      const sent = submit({ kind, on }, id);
      void sent.catch(() => { /* the user was told */ }).then(() => { waiting = null; if (!gone()) fill(hiddenNow); }); // one step later than the switch's own going back
      return sent;
    } });
    const active = quick("active", "Active"), joinable = quick("friends", "Friends can join"), switches = h("div", { class: "rx-psq" }, active.el, joinable.el);
    const hint = "Open to everyone on your friends list", people = mask(h("div", { class: "rx-psf", role: "group", "aria-label": hint, title: hint }), "friends");
    function fill(hidden: boolean): void {
      hiddenNow = hidden;
      const { seen, changing, refused } = about(id), d = seen?.d, never = !d && refused;
      line.textContent = renewal(id);

      switches.hidden = hidden || never || !ctx.get("servers.psQuick") || (!!d && (d.expired || (d.active === null && d.friendsAllowed === null)));
      switches.classList.toggle("ps-wait", !d); // unknown is not "off"
      for (const [kind, control, value] of [["active", active, d?.active], ["friends", joinable, d?.friendsAllowed]] as const) {
        control.el.hidden = value === null;
        if (kind !== waiting) control.set({ checked: value === true, disabled: changing || (kind === "friends" && d?.active === false) }); // disabled while it waits, it would lose the focus
      }

      const wanted = !hidden && !never && ctx.get("servers.psFriends") && (!d || (!d.expired && d.active !== false && d.friendsAllowed === true));
      if (wanted && d) askFriends();
      people.hidden = !wanted || friendsRefused || friends?.length === 0;
      people.style.visibility = d && friends ? "" : "hidden";
      if (wanted && d && friends && pictured !== friends) people.replaceChildren(...faces(pictured = friends));
    }
    return { els: [line, switches, people], fill };
  }
  function makeRow(first: PrivRow): Omit<Row, "key"> {
    const { id } = first, own = isMine(first);
    const marks = h("span", { style: { display: "contents" } }), count = h("span", { class: "num" });
    const mine = own ? ownParts(id) : null;
    const target = { kind: "private" as const, placeId, accessCode: first.accessCode ?? "" };
    // the notice names the game, not the server: a server's name is covered in streamer mode
    const covered = hides("servers"); // a link shows its address, with the code in it, while the pointer is on it
    const go = first.accessCode ? button({ label: "Join", size: "s", ...(covered ? {} : { href: privateJoinUrl(placeId, first.accessCode) }), onPress: (e) => { if (covered || plain(e)) void join(target, { press: e, notice: { kind: "server", title: gameName() } }); } }).el : null;
    go?.classList.add("rx-go");
    const more = iconButton({ icon: iMore, label: "More for this server", size: "s", onPress() {
      const pinned = saved.pinned.includes(id);
      openMenu(more.el, { label: "More for this server", items: saved.hidden.includes(id) ? [{ label: "Unhide", onPress: () => put(id, "hidden", false) }] : [
        { label: pinned ? "Unpin" : "Pin to top", icon: iPin, onPress: () => put(id, "pinned", !pinned) },
        ...(own ? ownItems(id) : []),
        { label: "Hide", onPress: () => void hide(id) }] });
    } });
    const el = h("li", { class: "ln rx-line", "data-pid": id }, h("div", null, h("div", { class: "ps-nm" }, mask(h("b", null, first.name), "servers"), marks),
      h("span", { class: "muted small" }, own ? "by you · " : first.owner ? [mask(h("span", null, `by ${first.owner}`), "servers"), " · "] : null, count), mine?.els), go, more.el);
    let words = "";
    const row: Omit<Row, "key"> = { el, server: first, off: own && !about(id).looks ? ctx.near(el, () => { if (!about(id).looks) look(id, about(id).asks > 0); }) : () => {}, // only the very first reading may be a shared one
      fill() {
      const { playing, max } = row.server, hidden = saved.hidden.includes(id);
      count.textContent = max ? `${number(playing)} of ${number(max)} players` : `${number(playing)} playing`;
      const d = own ? about(id).seen?.d : null;
      const now = [...(saved.pinned.includes(id) ? ["Pinned"] : []), ...(d?.expired ? ["Expired"] : d?.active === false ? ["Inactive"] : [])];
      if (words !== now.join()) { words = now.join(); marks.replaceChildren(...now.map((x) => badge(x, { tone: x === "Expired" ? "warn" : "neutral" }))); }
      if (go) go.hidden = hidden;
      mine?.fill(hidden);
    } };
    return row;
  }

  const title = h("h3"), list = h("ul", { id: "rx-private", class: "lines", "aria-label": "Private servers" }), status = h("div", { class: "muted small", role: "status" }), wait = skeleton("box", { count: 2, height: 56 }), lost = h("div", { hidden: true });
  const none = h("div", { role: "status", hidden: true }, emptyState({ title: "No private servers", text: "You can't join one in this game yet." }));
  const hiddenOnes = button({ label: "Show hidden", kind: "quiet", size: "s", onPress() { showHidden = !showHidden; draw(); } });
  hiddenOnes.el.id = "rx-show-hidden"; hiddenOnes.el.hidden = true;

  function draw(): void {
    const { shown, hidden } = arrangePrivate(rows, saved), view = showHidden ? [...shown, ...hidden] : shown;
    title.textContent = loaded ? `Private servers (${shown.length})` : "Private servers";
    hiddenOnes.set({ label: showHidden ? "Hide them again" : `Show ${hidden.length} hidden` }); hiddenOnes.el.hidden = !hidden.length;
    const keep = new Map(view.map((r) => [r.id, JSON.stringify([r.name, r.owner, r.ownerId, r.accessCode, hides("servers")])]));
    for (const [id, r] of drawn) if (keep.get(id) !== r.key) { r.off(); drawn.delete(id); }
    arrange(list, view.map((server) => {
      let r = drawn.get(server.id);
      if (r) r.server = server; else drawn.set(server.id, r = Object.assign(makeRow(server), { key: keep.get(server.id)! }));
      r.fill();
      return r.el;
    }));
    none.hidden = !loaded || rows.length > 0;
    status.textContent = [note, rows.length > 0 && !view.length && "All private servers of this game are hidden.", loaded && !complete && "This list may be incomplete: Roblox did not send all of it."].filter(Boolean).join(" ");
    drawLinks();
  }

  async function load(fresh: boolean): Promise<void> {
    if (busy) return;
    busy = true; note = ""; lost.hidden = true;
    if (!loaded) wait.hidden = false;
    try {
      const [got] = await Promise.all([serversOf(ctx, placeId, fresh), recall()]);
      if (gone()) return;
      if (got.error) store.limited(Promise.reject(got.error)).catch(() => { /* a rate limit starts the countdown everybody shares */ });
      if (got.complete || (!loaded && got.rows.length)) {
        ({ rows, complete } = got); loaded = true;
        for (const r of rows) { // one that was not near the screen yet is read by its row
          const y = yours.get(r.id);
          if (y && isMine(r) && (fresh ? y.asks > 0 : y.tried && !y.seen)) look(r.id);
        }
      } else if (loaded) note = "Couldn't refresh the private servers.";
      else { lost.replaceChildren(failed("Couldn't load the private servers.", got.error, () => void load(true))); lost.hidden = false; }
      wait.hidden = true; draw();
    } catch { /* the page was left */ } finally { busy = false; }
  }

  // ── saved links ──
  const linkRows = new Map<string, { key: string; el: HTMLElement }>(), linkList = h("ul", { class: "lines", "aria-label": "Saved links" });
  const field = (id: string, label: string, max?: number) => { const t = textField({ label, hideLabel: true, size: "s", placeholder: label, ...(max ? { maxLength: max } : {}), onInput: () => paste.set({ error: null }), onSubmit: () => void keep() }); t.input.id = id; mask(t.input, "servers"); return t; };
  const paste = field("rx-link-in", "Invite link to a private server"), name = field("rx-link-name", "Name (optional)", 60);
  const keepIt = button({ label: "Save link", size: "s", onPress: () => keep() });
  keepIt.el.id = "rx-link-save";
  let keeping = false;
  async function keep(): Promise<void> {
    if (keeping) return;
    const link = paste.input.value, called = name.input.value;
    keeping = true; keepIt.set({ busy: true });
    const why = await remember((now) => addLink(now, placeId, link, called), noLinks);
    keeping = false; keepIt.set({ busy: false });
    if (gone()) return;
    if (why) return paste.set({ error: why });
    if (paste.input.value === link) paste.set({ value: "", error: null }); // the next one may be typed already
    if (name.input.value === called) name.set({ value: "" });
  }
  const forget = (l: SavedLink) => take("Link removed", noLinks, (now) => removeLink(now, l.url), (now, was) => {
    const next = addLink(now, placeId, l.url, l.name, l.at); // once, and only while there is room
    return next === now ? now : { ...now, links: insert(now.links, Math.max(0, was.links.findIndex((x) => x.url === l.url)), next.links[0]!) };
  });
  function linkRow(l: SavedLink, when: string): HTMLElement {
    const open = button({ label: "Open", size: "s", ...(hides("servers") ? { onPress: () => location.assign(l.url) } : { href: l.url }) }).el;
    open.title = "Opens a Roblox page that joins the server";
    return h("li", { class: "ln", "data-url": l.url }, h("div", null, mask(h("b", null, l.name || "Unnamed link"), "servers"), h("span", { class: "muted small" }, when)), open,
      iconButton({ icon: iLink, label: "Copy this link", size: "s", onPress: () => copy(l.url) }).el, iconButton({ icon: iClose, label: "Remove this saved link", size: "s", onPress: () => void forget(l) }).el);
  }
  const links = disclosure({ label: "Saved links", body: [linkList, h("div", { class: "ps-form" }, paste.el, name.el, keepIt.el)] satisfies Child }), linksTitle = links.el.querySelector("button > span")!;
  links.el.id = "rx-saved-links";
  function drawLinks(): void {
    const mine = linksFor(saved, placeId), old = new Map(linkRows);
    linkRows.clear();
    arrange(linkList, mine.map((l) => {
      const when = l.at ? `Saved ${date(l.at)}` : "Saved", key = `${l.name}|${when}|${hides("servers")}`, had = old.get(l.url), el = had?.key === key ? had.el : linkRow(l, when);
      linkRows.set(l.url, { key, el });
      return el;
    }));
    linksTitle.textContent = `Saved links (${mine.length})`;
  }

  // ── start ──
  let told = false;
  if (me) ctx.undo(watchSaved(me, SAVED.private, (raw) => { told = true; saved = normalizePrivate(raw); draw(); }));
  /** Read before the first rows are drawn, so a hidden server never flashes, and again at a Refresh: one read can fail. */
  const recall = async () => { if (me && !told) await readSaved(me, SAVED.private, normalizePrivate).then((s) => { if (!told) saved = s; }, () => { /* can't be read: what is shown stays, at first nothing */ }); };
  ctx.watch(["servers.psQuick", "servers.psFriends", "servers.psRegen", "ui.dateFormat", "streamer.preset", "streamer.p.servers"], draw);
  const el = h("div", { class: "part" }, h("div", { class: "head" }, title, hiddenOnes.el), wait, list, none, lost, status, links.el,
    h("p", { class: "muted small" }, `Pins, hidden servers and saved links (at most ${LINK_CAP}) stay on this device. Roblox's own list is not changed.`));
  draw(); void load(false);
  return { el, refresh: () => void load(true) };
}
