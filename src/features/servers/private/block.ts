// The private servers of this game: Roblox's list with pins, hidden ones and saved links from this computer, and tools for your own servers.
// Nothing here is asked before you open it.
// Adapted from RoValra (GPL-3.0) content/features/games/pinPrivateServers.js and hidePrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-210.js (quick options 29440-29860, friends who can join 31705-31785).
import { h, type Ctx } from "../../../core";
import { passes } from "../../../core/again";
import { date, number } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { read, viewer } from "../../../core/net";
import { button, iconButton, mask } from "../../../ui";
import type { MenuItem } from "../../../ui/api";
import { openMenu } from "../../../ui/float.shared";
import { avatar, badge, disclosure, failed, reorder, skeleton } from "../../../ui/flow.shared";
import { confirm } from "../../../ui/window.shared";
import { checkbox, textField } from "../../../ui/forms.shared";
import { iClose, iLink, iMore, iPin } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { copy, plain } from "../game/card";
import { privateJoinUrl, rows } from "../game/model.shared";
import { changeSaved, readSaved, SAVED, watchSaved, type ServerStore } from "../game/store.shared";
import { join } from "../public";
import { canRegenerate, renewalText, safeInviteLink, seenServer, type VipDetails } from "./details";
import { change } from "./io";
import { serversOf } from "./lists";
import { psUrl, type Change, type Ps } from "./model";
import { addLink, arrangePrivate, linksFor, LINK_CAP, normalizePrivate, openPrivate, PRIVATE_CAP, removeLink, toggleHide, togglePin, type PrivateState, type PrivRow, type SavedLink } from "./saved";

type Mine = { d: VipDetails; ps: Ps };
type Row = { el: HTMLElement; draw(): void };

export function block(ctx: Ctx, store: ServerStore): { el: HTMLElement; refresh(): void } {
  const { placeId } = store, me = viewer(), day = (ms: number) => date(ms);
  let list: PrivRow[] | null = null, state: PrivateState = { pinned: [], hidden: [], links: [] }, ready = false, showHidden = false, short = false;
  const details = new Map<string, Mine | null>(), cards = new Map<string, Row>(); // null: Roblox did not say
  const title = h("h3", null, "Private servers"), hiddenLink = button({ label: "", kind: "quiet", size: "s", onPress() { showHidden = !showHidden; draw(); } });
  hiddenLink.el.id = "rx-show-hidden"; hiddenLink.el.hidden = true;
  const servers = h("ul", { id: "rx-private", class: "lines" }), none = h("div", { class: "muted", role: "status" }), links = h("ul", { class: "lines" });
  const wait = skeleton("box", { count: 2, height: 56 });

  const edit = async (run: (now: PrivateState) => PrivateState): Promise<boolean> => {
    if (!me || !ready) { toast({ text: "Your saved private servers can't be read, so nothing was changed.", kind: "bad" }); return false; }
    try { await changeSaved(me, SAVED.private, openPrivate, run); return true; }
    catch (e) { toast({ text: e instanceof RangeError ? e.message : "Couldn't save. Nothing was changed.", kind: "bad" }); return false; }
  };
  /** Set, not flipped: a second press that comes late can't undo the first. */
  const put = (id: string, into: "pinned" | "hidden", on: boolean) => edit((now) => {
    if (now[into].includes(id) === on) return now;
    if (on && now[into].length >= PRIVATE_CAP) throw new RangeError(`You have ${PRIVATE_CAP} ${into} servers, the most ROXTRA keeps. ${into === "pinned" ? "Unpin" : "Unhide"} one first.`);
    return into === "pinned" ? togglePin(now, id) : toggleHide(now, id);
  });

  // ── your own servers: one more request each, when the row comes on screen ──
  async function ask(r: PrivRow, fresh = false): Promise<Mine | null> {
    return await read(ctx, psUrl(Number(r.id)), { private: true, retry: false, ...(fresh ? { fresh: true } : {}), parse: (raw) => seenServer(raw, r.id) });
  }
  const look = async (r: PrivRow, fresh: boolean) => { try { details.set(r.id, await ask(r, fresh)); } catch (e) { if (!details.get(r.id)) details.set(r.id, null); throw e; } finally { if (!ctx.signal.aborted) cards.get(r.id)?.draw(); } };
  const load = (r: PrivRow, fresh = false) => look(r, fresh).catch((e: unknown) => { if (passes(e)) void ctx.again(() => look(r, true)); }); // a press waits for the first answer only
  /** Rejects when it did not happen, so a tick flips back by itself. */
  async function act(r: PrivRow, setting: "servers.psRegen" | "servers.psQuick", c: Change): Promise<void> {
    const seen = await ask(r, true).catch(() => null); // the name in the confirm is Roblox's, for this id, now
    if (!seen || !me) { toast({ text: "Couldn't read this server. Nothing was changed.", kind: "bad" }); throw new Error("unread"); }
    const res = await change(ctx, setting, seen.ps, c, me, () => ask(r, true).then((m) => m?.ps ?? null));
    if (ctx.signal.aborted) return;
    if (res.text) toast({ text: res.text, kind: res.state === "done" ? "good" : "bad" });
    if (res.state === "done" || res.state === "unknown") await load(r, true);
    if (res.state !== "done") throw new Error(res.state);
  }
  // your friends' faces, once, only when one of your servers lets them in
  let faces: Promise<number[] | null> | null = null;
  const friends = () => faces ??= read(ctx, `https://friends.roblox.com/v1/users/${me}/friends`, { private: true, parse: (raw) => rows((raw as { data?: unknown } | null)?.data).map((f) => Number(f["id"])).filter((n) => Number.isSafeInteger(n) && n > 0) })
    .catch(() => { faces = null; return null; });
  const faceOf = (id: number) => { const el = h("span", { style: { display: "flex" } }, avatar({ name: "·", size: 24 })); void thumb(ctx, "users/avatar-headshot", id, "48x48").then((src) => { if (src) el.replaceChildren(avatar({ name: "·", src, size: 24 })); }, () => {}); return el; };

  function serverRow(r: PrivRow): Row {
    const own = !!me && r.ownerId === me;
    const marks = h("span", { style: { display: "flex", gap: "6px" } }), sub = h("span", { class: "muted small num" }), money = mask(h("span", { class: "muted small rx-renew" }), "robux"), extra = h("div", { hidden: true, style: { flex: "1 0 100%" } });
    const active = checkbox({ label: "Active", onChange: (on) => act(r, "servers.psQuick", { kind: "active", on }) }), open = checkbox({ label: "Friends can join", onChange: (on) => act(r, "servers.psQuick", { kind: "friends", on }) });
    const ticks = h("div", { class: "rx-psq", hidden: true, style: { display: "flex", gap: "16px" } }, active.el, open.el), who = mask(h("div", { class: "rx-psf", hidden: true, title: "Your friends can join this server" }), "friends");
    extra.append(ticks, who);
    const go = r.accessCode ? button({ label: "Join", size: "s", href: privateJoinUrl(placeId, r.accessCode), onPress(e) {
      if (!plain(e)) return;
      void join({ kind: "private", placeId, accessCode: r.accessCode! }, { press: e, notice: { kind: "server", title: document.querySelector(".game-title-container h1")?.textContent ?? "" } });
    } }).el : null;
    go?.classList.add("rx-go");
    const more = iconButton({ icon: iMore, label: "More for this server", size: "s", onPress() {
      const pinned = state.pinned.includes(r.id), hidden = state.hidden.includes(r.id), items: MenuItem[] = [];
      if (!hidden) items.push({ label: pinned ? "Unpin" : "Pin to top", icon: iPin, onPress: () => void put(r.id, "pinned", !pinned) });
      if (own && !hidden) items.push({ label: "Copy invite link", icon: iLink, onPress: () => void ask(r, true).then((m) => { const url = m ? safeInviteLink(m.d.link) : null; if (url) copy(url, "Invite link copied"); else toast({ text: "No invite link yet.", kind: "bad" }); }, () => toast({ text: "Couldn't read the invite link.", kind: "bad" })) });
      if (own && !hidden && ctx.get("servers.psRegen") && canRegenerate(details.get(r.id)?.d ?? null)) items.push({ label: "New invite link…", danger: true, onPress: () => void act(r, "servers.psRegen", { kind: "link" }).catch(() => {}) });
      items.push({ label: hidden ? "Unhide" : "Hide", onPress: () => void put(r.id, "hidden", !hidden) });
      openMenu(more.el, { label: "More for this server", items });
    } });
    const el = h("li", { class: "ln rx-line", "data-pid": r.id, style: { flexWrap: "wrap" } }, h("div", null, h("div", { style: { display: "flex", gap: "8px", alignItems: "center" } }, mask(h("b", null, r.name), "servers"), marks), sub, money), go, more.el, extra);
    let faced = false;
    const draw = () => {
      const m = details.get(r.id), d = m?.d, hidden = state.hidden.includes(r.id), quick = ctx.get("servers.psQuick") && !!d && !d.expired && !hidden;
      marks.replaceChildren(...(state.pinned.includes(r.id) ? [badge("Pinned", { icon: iPin })] : []), ...(d && !d.expired && d.active === false ? [badge("Inactive", { tone: "warn" })] : []), ...(d?.expired ? [badge("Expired", { tone: "bad" })] : []));
      sub.replaceChildren(...(own ? ["by you · "] : r.owner ? [mask(h("span", null, `by ${r.owner}`), "servers"), " · "] : []), r.max ? `${r.playing} of ${r.max} players` : `${r.playing} playing`);
      money.hidden = !own; money.textContent = m === undefined ? "Loading details…" : renewalText(d ?? null, Date.now(), day);
      if (go) go.hidden = hidden;
      ticks.hidden = !quick; active.el.hidden = d?.active === null; open.el.hidden = d?.friendsAllowed === null;
      active.set({ checked: d?.active === true }); open.set({ checked: d?.friendsAllowed === true, disabled: d?.active === false });
      const face = own && !hidden && ctx.get("servers.psFriends") && d?.friendsAllowed === true && d.active !== false;
      who.hidden = !face; extra.hidden = !quick && !face;
      if (face && !faced) { faced = true; void friends().then((f) => { if (f?.length) who.replaceChildren(h("div", { style: { display: "flex", alignItems: "center", gap: "4px", marginTop: "4px" } }, f.slice(0, 5).map(faceOf), f.length > 5 ? h("span", { class: "muted small" }, `+${number(f.length - 5)}`) : null)); else faced = false; }); }
    };
    if (own) ctx.near(el, () => { if (!details.has(r.id)) void load(r); });
    return { el, draw };
  }

  function draw(): void {
    if (ctx.signal.aborted || !list) return;
    const { shown, hidden } = arrangePrivate(list, state), all = [...shown, ...(showHidden ? hidden : [])];
    title.textContent = `Private servers (${shown.length})`;
    hiddenLink.el.hidden = !hidden.length; hiddenLink.set({ label: showHidden ? "Hide the hidden" : `${hidden.length} hidden: show` });
    void reorder(servers, () => {
      const keep = new Set(all.map((r) => r.id));
      for (const [id, c] of cards) if (!keep.has(id)) { cards.delete(id); c.el.remove(); }
      let at = servers.firstElementChild;
      for (const r of all) {
        let c = cards.get(r.id);
        if (!c) cards.set(r.id, c = serverRow(r));
        c.draw();
        while (at?.hasAttribute("data-rx-leaving")) at = at.nextElementSibling;
        if (at === c.el) at = at.nextElementSibling; else servers.insertBefore(c.el, at);
      }
    });
    none.hidden = all.length > 0 && !short; none.textContent = short ? "This list may be incomplete: Roblox did not send all of it." : list.length ? "Everything is hidden." : "No private servers listed for you on this game.";
  }

  // ── links people gave you ──
  const saved = disclosure({ label: "Saved links", body: () => h("div", { class: "part" }, links, form) });
  saved.el.id = "rx-saved-links";
  const url = textField({ label: "Private server link", hideLabel: true, placeholder: "Paste a private server link", onInput: () => url.set({ error: null }), onSubmit: () => void save() }), name = textField({ label: "Name (optional)", hideLabel: true, placeholder: "Name (optional)", maxLength: 60, onSubmit: () => void save() });
  url.input.id = "rx-link-in"; name.input.id = "rx-link-name"; url.el.style.flex = "2"; name.el.style.flex = "1"; mask(url.input, "servers"); mask(name.input, "servers");
  const add = button({ label: "Save link", onPress: () => void save() });
  add.el.id = "rx-link-save";
  const form = h("div", { style: { display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "start" } }, url.el, name.el, add.el);
  async function save(): Promise<void> {
    if (!me) return url.set({ error: "Log in to Roblox to save this." });
    if (!ready) return url.set({ error: "Your saved links can't be read, so nothing was changed." });
    try { await changeSaved(me, SAVED.private, openPrivate, (now) => addLink(now, placeId, url.input.value, name.input.value)); url.set({ value: "", error: null }); name.set({ value: "" }); }
    catch (e) { url.set({ error: e instanceof Error && e.message ? e.message : "Couldn't save the link." }); }
  }
  async function unsave(l: SavedLink): Promise<void> {
    if (await confirm({ title: "Remove this saved link?", confirm: "Remove", danger: true, body: h("div", { style: { display: "grid", gap: "8px" } }, mask(h("div", null, l.name || "Private server link"), "servers"), h("div", { class: "muted small" }, "Only the link saved in ROXTRA goes. Without it you need the invite again.")) }) && !ctx.signal.aborted) await edit((now) => removeLink(now, l.url));
  }
  function drawLinks(): void {
    const mine = linksFor(state, placeId), old = new Map([...links.children].map((e) => [(e as HTMLElement).dataset["url"], e]));
    const label = saved.el.querySelector("button>span"); if (label) label.textContent = `Saved links (${mine.length})`;
    void reorder(links, () => links.replaceChildren(...mine.map((l) => {
      const same = old.get(l.url);
      if (same && !same.hasAttribute("data-rx-leaving")) return same;
      const open = button({ label: "Open", size: "s", href: l.url }).el;
      open.title = "Opens Roblox's own join page for this link";
      return h("li", { class: "ln", "data-url": l.url }, h("div", null, mask(h("b", null, l.name || "Private server link"), "servers"), h("span", { class: "muted small" }, l.at ? `Saved ${day(l.at)}` : "")), open,
        iconButton({ icon: iLink, label: "Copy this link", size: "s", onPress: () => copy(l.url, "Link copied") }).el, iconButton({ icon: iClose, label: "Remove this saved link", size: "s", onPress: () => void unsave(l) }).el);
    })));
  }

  // ── start, and again with Refresh ──
  let busy = false;
  async function fill(fresh: boolean): Promise<void> {
    if (busy) return;
    busy = true;
    if (!list) { none.hidden = true; servers.before(wait); }
    try {
      if (me && !ready) try { state = await readSaved(me, SAVED.private, openPrivate); ready = true; } catch { /* shown as empty, and never saved over */ }
      drawLinks();
      const got = await serversOf(ctx, placeId, fresh);
      if (got.error && (list || !got.rows.length)) await store.limited(Promise.reject(got.error)); // half a list never takes the place of the one on screen
      const old = new Map(list?.map((r) => [r.id, r]));
      list = got.rows.map((r) => {
        const was = old.get(r.id);
        if (was && JSON.stringify({ ...was, playing: r.playing }) === JSON.stringify(r)) return Object.assign(was, { playing: r.playing }); // its row stays and says the new number
        if (was) { cards.get(r.id)?.el.remove(); cards.delete(r.id); }
        return r;
      });
      short = !got.complete;
      wait.remove(); draw();
      for (const r of list) if (details.has(r.id) && (fresh || details.get(r.id) === null)) void load(r, true); // Refresh reads the settings again too, else only what failed before
    } catch (e) {
      if (ctx.signal.aborted) return;
      wait.remove();
      if (list) toast({ text: "Couldn't refresh the private servers.", kind: "bad" });
      else { none.hidden = false; none.replaceChildren(failed("Couldn't load the private servers.", e, () => void fill(true))); }
    } finally { busy = false; }
  }
  if (me) ctx.undo(watchSaved(me, SAVED.private, (raw) => { try { state = openPrivate(raw); ready = true; } catch { ready = false; } draw(); drawLinks(); }));
  void fill(false);
  ctx.watch(["servers.psQuick", "servers.psFriends", "servers.psRegen", "ui.dateFormat"], () => { for (const c of cards.values()) c.draw(); });
  const el = h("div", { class: "part" }, h("div", { class: "head" }, title, hiddenLink.el), wait, servers, none, saved.el, h("p", { class: "muted small" }, `Pins, hidden servers and saved links (at most ${LINK_CAP}) stay on this device. Roblox's own list is not changed.`));
  return { el, refresh: () => void fill(true) };
}
