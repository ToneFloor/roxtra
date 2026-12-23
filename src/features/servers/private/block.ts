// The private servers of one game: what Roblox lists for you, with pins, hiding, quick tools for your own, and saved invite links.
import { h, type Child, type Ctx } from "../../../core";
import { passes } from "../../../core/again";
import { date, number, robux } from "../../../core/format";
import { rows as dataRows, thumb } from "../../../core/lookups";
import { read, viewer } from "../../../core/net";
import { button, iconButton, mask, use } from "../../../ui";
import { avatar, badge, disclosure, emptyState, failed, skeleton } from "../../../ui/flow.shared";
import { openMenu } from "../../../ui/float.shared";
import { textField, toggle } from "../../../ui/forms.shared";
import { iClose, iLink, iMore, iPin } from "../../../ui/icons";
import { copy, toast, undoable } from "../../../ui/toast.shared";
import { arrange, plain } from "../game/card";
import { privateJoinUrl } from "../game/model.shared";
import { changeSaved, gameName, readSaved, SAVED, watchSaved, type ServerStore } from "../game/store.shared";
import { join } from "../public";
import { canRegenerate, seenServer } from "./details";
import { change, copyInvite } from "./io";
import { serversOf } from "./lists";
import { normalizePs, psUrl, renewalLine, type Change, type Ps } from "./model";
import { addLink, arrangePrivate, LINK_CAP, linksFor, normalizePrivate, openPrivate, PRIVATE_CAP, removeLink, toggleHide, togglePin, type PrivateState, type PrivRow, type SavedLink } from "./saved";

const CSS = `.ps-nm{display:flex;align-items:center;gap:8px;min-width:0}.ps-nm>b{flex:0 1 auto}.ps-nm>.k-bg{flex:none}
.rx-psq{display:grid;gap:4px;max-width:240px;margin-top:4px}.rx-psf{display:flex;align-items:center;gap:4px;margin-top:4px}
.ps-form{display:grid;gap:8px;margin-top:8px;max-width:480px;justify-items:start}.ps-form>:not(button){width:100%}`;
const FACES = 5;

type Seen = NonNullable<ReturnType<typeof seenServer>> & { /** As its settings page reads it. null: a part is missing. */ full: Ps | null };
type Row = { key: string; el: HTMLElement; server: PrivRow; /** Everything that can change without a new row. */ fill(): void; off(): void };

export function block(ctx: Ctx, store: ServerStore): { el: HTMLElement; refresh(): void } {
  use(CSS);
  const { placeId } = store, me = viewer(), gone = () => ctx.signal.aborted;
  let rows: PrivRow[] = [], saved = normalizePrivate(undefined), showHidden = false, busy = false, loaded = false, complete = true, note = "";
  /** Your own servers whose row came near the screen. null: Roblox did not give them. */
  const details = new Map<string, Seen | null>(), asked = new Map<string, number>(), changing = new Map<string, Change["kind"]>();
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

  // ── details of your own servers ──
  const ask = (id: string, fresh: boolean) => read(ctx, psUrl(Number(id)), { parse: (raw) => { const seen = seenServer(raw, id); return seen && { ...seen, full: normalizePs(raw) }; }, private: true, fresh, retry: false });
  const know = (id: string, seen: Seen | null) => { details.set(id, seen ?? details.get(id) ?? null); drawn.get(id)?.fill(); };
  async function look(id: string): Promise<void> {
    const turn = (asked.get(id) ?? 0) + 1;
    asked.set(id, turn);
    const current = () => !gone() && asked.get(id) === turn; // a later reading knows better
    try { const seen = await ask(id, turn > 1); if (current()) know(id, seen); }
    catch (e) { if (!current()) return; know(id, null); if (passes(e)) throw e; }
  }
  const load1 = (id: string) => void ctx.again(() => look(id));

  /** A change of the account: read anew, asked about, sent once, read again. Rejects unless Roblox confirmed it, so a switch goes back. */
  async function alter(id: string, setting: "servers.psQuick" | "servers.psRegen", c: Change): Promise<void> {
    if (changing.has(id)) throw new Error("One change at a time");
    changing.set(id, c.kind); drawn.get(id)?.fill(); // its other controls are off until Roblox was read again
    const state = await attempt(id, setting, c).catch(() => "");
    if (!gone() && (state === "done" || state === "unknown")) await look(id).catch(() => load1(id));
    changing.delete(id);
    setTimeout(() => { if (!gone()) drawn.get(id)?.fill(); }); // after the switch went back: what Roblox said last
    if (state !== "done") throw new Error("Not changed");
  }
  async function attempt(id: string, setting: "servers.psQuick" | "servers.psRegen", c: Change): Promise<string> {
    const seen = await ask(id, true).catch(() => null);
    if (gone()) return "";
    if (!seen) { bad("Couldn't read this server. Nothing was changed."); return ""; }
    if (c.kind !== "active" && !canRegenerate(seen.d)) { bad("This server is off or expired. Nothing was changed."); return ""; }
    const r = await change(ctx, setting, seen.ps, c, me!, async () => (await ask(id, true))?.ps ?? null);
    if (gone()) return "";
    if (r.state === "done") know(id, { ...seen, d: { ...seen.d, ...(c.kind === "active" ? { active: c.on } : c.kind === "friends" ? { friendsAllowed: c.on } : {}) } });
    if (r.text) toast({ text: r.text, kind: r.state === "done" ? "good" : "bad" });
    return r.state;
  }

  // ── your friends, for the faces: asked once, for the first server that needs them, and again when that answer got lost ──
  let friends: Promise<number[]> | null = null;
  const myFriends = () => friends ??= new Promise((go) => void ctx.again(async () => go(await read(ctx, `https://friends.roblox.com/v1/users/${me}/friends`, { private: true, maxAge: 600_000, retry: false, parse: (raw) => dataRows(raw).map((r) => Number(r["id"])).filter((n) => Number.isSafeInteger(n) && n > 0) }))));
  // Faces and switches: derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant.
  async function drawFaces(box: HTMLElement): Promise<void> {
    const all = await myFriends();
    if (gone() || box.firstChild) return;
    box.append(...all.slice(0, FACES).map((id) => {
      const spot = h("span", null, avatar({ name: " ", size: 24 }));
      thumb(ctx, "users/avatar-headshot", id, "48x48").then((src) => { if (src && !gone()) spot.replaceChildren(avatar({ name: " ", src, size: 24 })); }, () => { /* the blank one stays */ });
      return spot;
    }), all.length > FACES ? h("span", { class: "muted small num" }, `+${number(all.length - FACES)}`) : "");
  }

  // ── rows ──
  const drawn = new Map<string, Row>();
  function makeRow(first: PrivRow): Omit<Row, "key"> {
    const { id } = first, own = isMine(first);
    const marks = h("span", { style: { display: "contents" } }), count = h("span", { class: "num" }), renew = mask(h("span", { class: "muted small rx-renew", hidden: !own, style: { whiteSpace: "normal" } }), "robux");
    const faces = mask(h("div", { class: "rx-psf", hidden: true, title: "Your friends can join this server" }), "friends");
    const quickly = (label: string, kind: "active" | "friends") => {
      const t = toggle({ label, onChange: (on) => alter(id, "servers.psQuick", { kind, on }) });
      t.el.hidden = true;
      return t;
    };
    const active = quickly("Active", "active"), open = quickly("Friends can join", "friends"), switches = h("div", { class: "rx-psq", hidden: true }, active.el, open.el);
    const target = { kind: "private" as const, placeId, accessCode: first.accessCode ?? "" };
    // the notice names the game, not the server: a server's name is covered in streamer mode
    const go = first.accessCode ? button({ label: "Join", size: "s", href: privateJoinUrl(placeId, first.accessCode), onPress: (e) => { if (plain(e)) void join(target, { press: e, notice: { kind: "server", title: gameName() } }); } }).el : null;
    go?.classList.add("rx-go");
    const more = iconButton({ icon: iMore, label: "More for this server", size: "s", onPress() {
      const pinned = saved.pinned.includes(id);
      openMenu(more.el, { label: "More for this server", items: saved.hidden.includes(id) ? [{ label: "Unhide", onPress: () => put(id, "hidden", false) }] : [
        { label: pinned ? "Unpin" : "Pin to top", icon: iPin, onPress: () => put(id, "pinned", !pinned) },
        ...(own ? [{ label: "Copy invite link", icon: iLink, onPress: () => void copyInvite(ctx, ask(id, true).then((seen) => seen && seen.d)) }] : []),
        ...(own && ctx.get("servers.psRegen") && canRegenerate(details.get(id)?.d ?? null) ? [{ label: "New invite link", danger: true, disabled: changing.has(id), onPress: () => { alter(id, "servers.psRegen", { kind: "link" }).catch(() => { /* told there */ }); } }] : []),
        { label: "Hide", onPress: () => void hide(id) }] });
    } });
    const el = h("li", { class: "ln rx-line", "data-pid": id }, h("div", null, h("div", { class: "ps-nm" }, mask(h("b", null, first.name), "servers"), marks),
      h("span", { class: "muted small" }, own ? "by you · " : first.owner ? [mask(h("span", null, `by ${first.owner}`), "servers"), " · "] : null, count), renew, switches, faces), go, more.el);
    let words = "";
    const row: Omit<Row, "key"> = { el, server: first, off: own ? ctx.near(el, () => { if (!details.has(id)) load1(id); }) : () => {}, fill() {
      const { playing, max } = row.server, seen = details.get(id), d = seen?.d, full = seen?.full, hidden = saved.hidden.includes(id), over = !!d?.expired;
      count.textContent = max ? `${number(playing)} of ${number(max)} players` : `${number(playing)} playing`;
      const now = [saved.pinned.includes(id) && "Pinned", over ? "Expired" : d?.active === false && "Inactive"].filter((x) => x !== false);
      if (words !== now.join()) { words = now.join(); marks.replaceChildren(...now.map((x) => badge(x, { tone: x === "Expired" ? "warn" : "neutral" }))); }
      if (go) go.hidden = hidden;
      if (!own) return;
      renew.textContent = changing.has(id) ? "Checking…" : seen === undefined ? "Loading details…" : full ? `${full.sub.price > 0 ? `${robux(full.sub.price)} a month · ` : full.sub.price === 0 ? "" : "Price unknown · "}${renewalLine(full)}` : "Details unavailable";
      const quick = ctx.get("servers.psQuick") && !!d && !over && !hidden;
      switches.hidden = !quick || (d.active === null && d.friendsAllowed === null);
      const held = changing.get(id); // the pressed switch waits by itself and keeps the focus
      if (d) {
        active.el.hidden = d.active === null; active.set({ ...(held ? {} : { checked: d.active === true }), disabled: !!held && held !== "active" });
        open.el.hidden = d.friendsAllowed === null; open.set({ ...(held ? {} : { checked: d.friendsAllowed === true }), disabled: d.active === false || (!!held && held !== "friends") });
      }
      faces.hidden = !(ctx.get("servers.psFriends") && !hidden && d?.friendsAllowed && d.active !== false && !over);
      if (!faces.hidden && !faces.firstChild) void drawFaces(faces);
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
    const keep = new Map(view.map((r) => [r.id, JSON.stringify([r.name, r.owner, r.ownerId, r.accessCode])]));
    for (const [id, r] of drawn) if (keep.get(id) !== r.key) { r.off(); drawn.delete(id); }
    arrange(list, view.map((server) => {
      let r = drawn.get(server.id);
      if (r) r.server = server; else drawn.set(server.id, r = Object.assign(makeRow(server), { key: keep.get(server.id)! }));
      r.fill();
      return r.el;
    }));
    none.hidden = !loaded || rows.length > 0;
    status.textContent = [note, rows.length > 0 && !view.length && "Everything is hidden.", loaded && !complete && "This list may be incomplete: Roblox did not send all of it."].filter(Boolean).join(" ");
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
        for (const { id } of rows) if (fresh ? details.has(id) : details.get(id) === null) load1(id);
      } else if (loaded) note = "Couldn't refresh the private servers.";
      else { lost.replaceChildren(failed("Couldn't load the private servers.", got.error, () => void load(true))); lost.hidden = false; }
      wait.hidden = true; draw();
    } catch { /* the page was left */ } finally { busy = false; }
  }

  // ── saved links ──
  const linkRows = new Map<string, { key: string; el: HTMLElement }>(), linkList = h("ul", { class: "lines", "aria-label": "Saved links" });
  const field = (id: string, label: string, max?: number) => { const t = textField({ label, hideLabel: true, size: "s", placeholder: label, ...(max ? { maxLength: max } : {}), onInput: () => paste.set({ error: null }), onSubmit: () => void keep() }); t.input.id = id; mask(t.input, "servers"); return t; };
  const paste = field("rx-link-in", "Paste a private server link"), name = field("rx-link-name", "Name (optional)", 60);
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
    const open = button({ label: "Open", size: "s", href: l.url }).el;
    open.title = "Opens Roblox's own join page for this link";
    return h("li", { class: "ln", "data-url": l.url }, h("div", null, mask(h("b", null, l.name || "Private server link"), "servers"), h("span", { class: "muted small" }, when)), open,
      iconButton({ icon: iLink, label: "Copy this link", size: "s", onPress: () => copy(l.url) }).el, iconButton({ icon: iClose, label: "Remove this saved link", size: "s", onPress: () => void forget(l) }).el);
  }
  const links = disclosure({ label: "Saved links", body: [linkList, h("div", { class: "ps-form" }, paste.el, name.el, keepIt.el)] satisfies Child }), linksTitle = links.el.querySelector("button > span")!;
  links.el.id = "rx-saved-links";
  function drawLinks(): void {
    const mine = linksFor(saved, placeId), old = new Map(linkRows);
    linkRows.clear();
    arrange(linkList, mine.map((l) => {
      const when = l.at ? `Saved ${date(l.at)}` : "Saved", key = `${l.name}|${when}`, had = old.get(l.url), el = had?.key === key ? had.el : linkRow(l, when);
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
  ctx.watch(["servers.psQuick", "servers.psFriends", "servers.psRegen", "ui.dateFormat"], draw);
  const el = h("div", { class: "part" }, h("div", { class: "head" }, title, hiddenOnes.el), wait, list, none, lost, status, links.el,
    h("p", { class: "muted small" }, `Pins, hidden servers and saved links (at most ${LINK_CAP}) stay on this device. Roblox's own list is not changed.`));
  draw(); void load(false);
  return { el, refresh: () => void load(true) };
}
