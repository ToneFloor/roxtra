// The private servers of this game: Roblox's list with pins, hidden ones and saved links from this computer, and tools for your own servers.
// Nothing here is asked before you open it.
// Adapted from RoValra (GPL-3.0) content/features/games/pinPrivateServers.js and hidePrivateServers.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-210.js (quick options 29440-29860, friends who can join 31705-31785).
import { h, type Ctx } from "../../../core";
import { date, number } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { ApiError, pages, read, viewer } from "../../../core/net";
import { button, iconButton, mask } from "../../../ui";
import type { MenuItem } from "../../../ui/api";
import { openMenu } from "../../../ui/float.shared";
import { avatar, badge, disclosure, skeleton } from "../../../ui/flow.shared";
import { confirm } from "../../../ui/window.shared";
import { move } from "../move";
import { checkbox, textField } from "../../../ui/forms.shared";
import { iClose, iLink, iMore, iPin } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { copy, plain } from "../game/card";
import { privateJoinUrl, rows } from "../game/model.shared";
import { changeSaved, readSaved, SAVED, watchSaved, type ServerStore } from "../game/store.shared";
import { join } from "../public";
import { canRegenerate, normalizeVipDetails, renewalText, safeInviteLink, type VipDetails } from "./details";
import { change } from "./io";
import { psUrl, type Change, type Ps } from "./model";
import { addLink, arrangePrivate, linksFor, LINK_CAP, normalizePrivate, normalizePrivateRows, openPrivate, PRIVATE_CAP, removeLink, toggleHide, togglePin, type PrivateState, type PrivRow, type SavedLink } from "./saved";

const API = "https://games.roblox.com/v1/games/", MAX_PAGES = 5;
/** Not a list: the read failed, which is not the same as "you have none". */
function parseRows(raw: unknown): { items: unknown[]; next: string | null } {
  const o = raw as { data?: unknown; nextPageCursor?: unknown } | null;
  if (!Array.isArray(o?.data)) throw new Error("Roblox did not send a list");
  return { items: o.data, next: typeof o.nextPageCursor === "string" && o.nextPageCursor ? o.nextPageCursor : null };
}
type Mine = { d: VipDetails; ps: Ps };
type Row = { el: HTMLElement; draw(): void };

export function block(ctx: Ctx, store: ServerStore): HTMLElement {
  const { placeId } = store, me = viewer(), day = (ms: number) => date(ms);
  let list: PrivRow[] | null = null, state: PrivateState = { pinned: [], hidden: [], links: [] }, ready = false, showHidden = false, short = false;
  const details = new Map<string, Mine | null>(), cards = new Map<string, Row>(); // null: Roblox did not say
  const title = h("h3", null, "Private servers"), hiddenLink = button({ label: "", kind: "quiet", size: "s", onPress() { showHidden = !showHidden; draw(); } });
  hiddenLink.el.id = "rx-show-hidden"; hiddenLink.el.hidden = true;
  const servers = h("ul", { id: "rx-private", class: "lines" }), none = h("p", { class: "muted", role: "status" }), links = h("ul", { class: "lines" });
  const wait = skeleton("box", { count: 2, height: 56 });

  const edit = async (run: (now: PrivateState) => PrivateState): Promise<boolean> => {
    if (!me || !ready) { toast({ text: "Your saved private servers can't be read, so nothing was changed.", kind: "bad" }); return false; }
    try { await changeSaved(me, SAVED.private, openPrivate, run); return true; }
    catch (e) { toast({ text: e instanceof RangeError ? e.message : "Could not save. Nothing was changed.", kind: "bad" }); return false; }
  };
  /** Set, not flipped: a second press that comes late can't undo the first. */
  const put = (id: string, into: "pinned" | "hidden", on: boolean) => edit((now) => {
    if (now[into].includes(id) === on) return now;
    if (on && now[into].length >= PRIVATE_CAP) throw new RangeError(`You have ${PRIVATE_CAP} ${into} servers, the most ROXTRA keeps. ${into === "pinned" ? "Unpin" : "Unhide"} one first.`);
    return into === "pinned" ? togglePin(now, id) : toggleHide(now, id);
  });

  // ── your own servers: one more request each, when the row comes on screen ──
  async function ask(r: PrivRow, fresh = false): Promise<Mine | null> {
    const got = await read(ctx, psUrl(Number(r.id)), { private: true, retry: false, ...(fresh ? { fresh: true } : {}), parse: (raw): Mine | null => {
      const d = normalizeVipDetails(raw), o = raw as { id?: unknown; name?: unknown; subscription?: { canRenew?: unknown } } | null;
      if (!d || String(o?.id) !== r.id) return null;
      return { d, ps: { id: Number(r.id), name: typeof o?.name === "string" ? o.name : r.name, active: d.active === true, link: d.link, joinCode: "", game: { id: 0, name: document.querySelector(".game-title-container h1")?.textContent?.trim() ?? "", rootPlaceId: placeId },
        sub: { active: d.renews === true, expired: d.expired, expirationDate: d.expiresAt ? new Date(d.expiresAt).toISOString() : "", price: d.price ?? 0, canRenew: false, insufficient: false, priceChanged: false }, friendsAllowed: d.friendsAllowed === true, users: [] } };
    } });
    return got;
  }
  const load = async (r: PrivRow, fresh = false) => { try { details.set(r.id, await ask(r, fresh)); } catch { if (!details.get(r.id)) details.set(r.id, null); } if (!ctx.signal.aborted) cards.get(r.id)?.draw(); };
  /** Rejects when it did not happen, so a tick flips back by itself. */
  async function act(r: PrivRow, setting: "servers.psRegen" | "servers.psQuick", c: Change): Promise<void> {
    const seen = await ask(r, true).catch(() => null); // the name in the confirm is Roblox's, for this id, now
    if (!seen || !me) { toast({ text: "Could not read this server. Nothing was changed.", kind: "bad" }); throw new Error("unread"); }
    const res = await change(ctx, setting, seen.ps, c, me, () => ask(r, true).then((m) => m?.ps ?? null));
    if (ctx.signal.aborted) return;
    if (res.text) toast({ text: res.text, kind: res.state === "done" ? "good" : "bad" });
    if (res.state === "done" || res.state === "unknown") await load(r, true);
    if (res.state !== "done") throw new Error(res.state);
  }
  // your friends' faces, once, only when one of your servers lets them in
  let faces: Promise<{ src: (string | null)[]; more: number } | null> | null = null;
  const friends = () => faces ??= read(ctx, `https://friends.roblox.com/v1/users/${me}/friends`, { private: true, parse: (raw) => rows((raw as { data?: unknown } | null)?.data).map((f) => Number(f["id"])).filter((n) => Number.isSafeInteger(n) && n > 0) })
    .then(async (ids) => ids.length ? { src: await Promise.all(ids.slice(0, 5).map((id) => thumb(ctx, "users/avatar-headshot", id, "48x48").catch(() => null))), more: Math.max(0, ids.length - 5) } : null).catch(() => { faces = null; return null; });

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
      if (own && !hidden) items.push({ label: "Copy invite link", icon: iLink, onPress: () => void ask(r, true).then((m) => { const url = m ? safeInviteLink(m.d.link) : null; if (url) copy(url, "Invite link copied"); else toast({ text: "No invite link yet.", kind: "bad" }); }, () => toast({ text: "Could not read the invite link.", kind: "bad" })) });
      if (own && !hidden && ctx.get("servers.psRegen") && canRegenerate(details.get(r.id)?.d ?? null)) items.push({ label: "New invite link…", danger: true, onPress: () => void act(r, "servers.psRegen", { kind: "link" }).catch(() => {}) });
      items.push({ label: hidden ? "Unhide" : "Hide", onPress: () => void put(r.id, "hidden", !hidden) });
      openMenu(more.el, { label: r.name, items });
    } });
    const el = h("li", { class: "ln rx-line", "data-pid": r.id, style: { flexWrap: "wrap" } }, h("div", null, h("div", { style: { display: "flex", gap: "8px", alignItems: "center" } }, mask(h("b", null, r.name), "servers"), marks), sub, money), go, more.el, extra);
    let faced = false;
    const draw = () => {
      const m = details.get(r.id), d = m?.d, hidden = state.hidden.includes(r.id), quick = ctx.get("servers.psQuick") && !!d && !d.expired && !hidden;
      marks.replaceChildren(...(state.pinned.includes(r.id) ? [badge("Pinned", { icon: iPin })] : []), ...(d && !d.expired && d.active === false ? [badge("Inactive", { tone: "warn" })] : []), ...(d?.expired ? [badge("Expired", { tone: "bad" })] : []));
      sub.textContent = [own ? "by you" : r.owner ? `by ${r.owner}` : "", r.max ? `${r.playing} of ${r.max} people max` : `${r.playing} playing`].filter(Boolean).join(" · ");
      money.hidden = !own; money.textContent = m === undefined ? "Loading details…" : renewalText(d ?? null, Date.now(), day);
      if (go) go.hidden = hidden;
      ticks.hidden = !quick; active.el.hidden = d?.active === null; open.el.hidden = d?.friendsAllowed === null;
      active.set({ checked: d?.active === true }); open.set({ checked: d?.friendsAllowed === true, disabled: d?.active === false });
      const face = own && !hidden && ctx.get("servers.psFriends") && d?.friendsAllowed === true && d.active !== false;
      who.hidden = !face; extra.hidden = !quick && !face;
      if (face && !faced) { faced = true; void friends().then((f) => { if (f) who.replaceChildren(h("div", { style: { display: "flex", alignItems: "center", gap: "4px", marginTop: "4px" } }, f.src.map((src) => avatar({ name: "·", src, size: 24 })), f.more ? h("span", { class: "muted small" }, `+${number(f.more)}`) : null)); else faced = false; }); }
    };
    if (own) ctx.near(el, () => { if (!details.has(r.id)) void load(r); });
    return { el, draw };
  }

  function draw(): void {
    if (ctx.signal.aborted || !list) return;
    const { shown, hidden } = arrangePrivate(list, state), all = [...shown, ...(showHidden ? hidden : [])];
    title.textContent = `Private servers (${shown.length})`;
    hiddenLink.el.hidden = !hidden.length; hiddenLink.set({ label: showHidden ? "Hide the hidden" : `${hidden.length} hidden: show` });
    move(servers, () => {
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
    catch (e) { url.set({ error: e instanceof Error && e.message ? e.message : "Could not save the link." }); }
  }
  async function unsave(l: SavedLink): Promise<void> {
    if (await confirm({ title: "Remove this saved link?", confirm: "Remove", danger: true, body: h("div", { style: { display: "grid", gap: "8px" } }, mask(h("div", null, l.name || "Private server link"), "servers"), h("div", { class: "muted small" }, "Only the link saved in ROXTRA goes. Without it you need the invite again.")) }) && !ctx.signal.aborted) await edit((now) => removeLink(now, l.url));
  }
  function drawLinks(): void {
    const mine = linksFor(state, placeId), old = new Map([...links.children].map((e) => [(e as HTMLElement).dataset["url"], e]));
    const label = saved.el.querySelector("button>span"); if (label) label.textContent = `Saved links (${mine.length})`;
    move(links, () => links.replaceChildren(...mine.map((l) => {
      const same = old.get(l.url);
      if (same && !same.hasAttribute("data-rx-leaving")) return same;
      const open = button({ label: "Open", size: "s", href: l.url }).el;
      open.title = "Opens Roblox's own join page for this link";
      return h("li", { class: "ln", "data-url": l.url }, h("div", null, mask(h("b", null, l.name || "Private server link"), "servers"), h("span", { class: "muted small" }, l.at ? `Saved ${day(l.at)}` : "")), open,
        iconButton({ icon: iLink, label: "Copy this link", size: "s", onPress: () => copy(l.url, "Link copied") }).el, iconButton({ icon: iClose, label: `Remove the saved link ${l.name}`.trim(), size: "s", onPress: () => void unsave(l) }).el);
    })));
  }

  // ── start ──
  async function begin(): Promise<void> {
    if (me) {
      try { state = await readSaved(me, SAVED.private, openPrivate); ready = true; } catch { /* shown as empty, and never saved over */ }
      ctx.undo(watchSaved(me, SAVED.private, (raw) => { try { state = openPrivate(raw); ready = true; } catch { ready = false; } draw(); drawLinks(); }));
    }
    drawLinks();
    try {
      const got = await pages(ctx, (cursor) => `${API}${placeId}/private-servers?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { max: MAX_PAGES, private: true, retry: false, parse: parseRows });
      if (got.error && !got.items.length) await store.limited(Promise.reject(got.error));
      list = normalizePrivateRows(got.items);
      short = !got.complete;
      wait.remove(); draw();
    } catch (e) {
      if (ctx.signal.aborted) return;
      wait.remove(); none.hidden = false;
      none.replaceChildren(e instanceof ApiError && e.status === 429 ? "Roblox limits these lookups. " : "Couldn't load private servers. ", button({ label: "Try again", size: "s", onPress() { none.textContent = ""; void begin(); } }).el);
    }
  }
  void begin();
  ctx.watch(["servers.psQuick", "servers.psFriends", "servers.psRegen", "ui.dateFormat"], () => { for (const c of cards.values()) c.draw(); });
  return h("div", { class: "part" }, h("div", { class: "head" }, title, hiddenLink.el), wait, servers, none, saved.el, h("p", { class: "muted small" }, `Pins, hidden servers and saved links (at most ${LINK_CAP}) stay on this computer. Roblox's own list is not changed.`));
}
