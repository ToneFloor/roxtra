// Members: by role, search, last online, CSV. The bulk part is another file, loaded only when its setting is on.
import { h } from "../../core";
import { again } from "../../core/again";
import { dateTime, many, number } from "../../core/format";
import { button } from "../../ui";
import { select } from "../../ui/float.shared";
import { failed, skeleton, swap } from "../../ui/flow.shared";
import { checkbox, searchField } from "../../ui/forms.shared";
import { table } from "../../ui/list.shared";
import { lastOnline, readPage, roles as readRoles, sorry, usersUrl } from "./api";
import type { Tools } from "./config-tabs";
import { day, download, known } from "./format";
import { filterMembers, membersCsv, mergeMembers, parseMembers, type Member, type Role } from "./members";
import { pager } from "./pager";
import { person } from "./picture";

const ALL = 100, ASK = 200; // pages of 100 for "Load all"; members asked at once about when they were last online
type Row = { readonly m: Member; readonly seen: string | undefined; readonly picked: boolean };

/** Drawn again when the bulk setting changes. The old view ends, and a run in it too. */
export async function members(c: Tools): Promise<HTMLElement> {
  let life = new AbortController();
  const make = () => { life.abort(); const mine = life = new AbortController(); c.life.signal.addEventListener("abort", () => mine.abort(), { signal: mine.signal }); return view({ ...c, life: mine }); };
  const box = h("div", null, await make());
  const redo = () => {
    if (c.life.signal.aborted) return;
    const next = make(), mine = life;
    next.catch((e: unknown) => failed(sorry(e, "the members"), e, () => { void swap(box, skeleton("text", { count: 4 })); redo(); })).then((el) => { if (!mine.signal.aborted) void swap(box, el); });
  };
  if (c.my?.changeRank || c.my?.remove) c.page.watch(["groups.configBulk"], redo);
  return box;
}

async function view(c: Tools): Promise<HTMLElement> {
  let roles: readonly Role[] = [], late = () => {}; // without them the list still works: the filter and the new roles follow when Roblox answers
  await new Promise<void>((go) => { void again(c.life, c.page.name, async () => { try { roles = await readRoles(c.life, c.gid); } finally { go(); } late(); }); });
  const seen = new Map<number, string>(), picked = new Set<number>(), drawn = new Map<number, Row>();
  let roleId = 0, q = "", note = "", asking = false;
  const list = pager<Member>(c.life, { gap: 250, draw: () => draw(), add: mergeMembers, read: (raw) => parseMembers(raw, roles.find((r) => r.id === roleId)) });
  const visible = () => filterMembers(list.all, { q, roleId });
  const go = () => { note = ""; picked.clear(); const id = roleId; void list.restart((life, cursor) => readPage(life, usersUrl(c.gid, id), cursor, { private: true })); };

  const rights = c.page.get("groups.configBulk") && c.my && (c.my.changeRank || c.my.remove) ? c.my : null;
  const bulk = rights && (await import("./config-bulk")).bulkBar(c, rights, roles, { picked, all: () => list.all, shown: visible, draw: () => draw(), edit: (f) => list.edit(f) });
  const may = (m: Member) => !!rights && !!bulk?.on() && m.userId !== c.me && m.rank < rights.rank;

  const choices = () => [{ value: "0", label: "All roles (newest first)" }, ...roles.filter((r) => r.rank > 0).map((r) => ({ value: String(r.id), label: r.name, hint: known(r.members, number) }))];
  const rolePick = select({ label: "Role", size: "s", value: "0", choices: choices(), onChange: (v) => { roleId = Number(v); go(); } });
  late = () => { rolePick.set({ choices: choices() }); bulk?.roles(roles); };
  const find = searchField({ label: "Search members", size: "s", placeholder: "Name, username or ID", onSearch: (v) => { q = v; draw(); } });
  const more = button({ label: "Load more", size: "s", onPress: () => { void list.load(1); } }), every = button({ label: `Load all (up to ${number(ALL * 100)})`, size: "s", onPress: () => { void list.load(ALL); } });
  const stop = button({ label: "Stop", size: "s", onPress: () => list.stop() });
  const online = button({ label: "Last online", size: "s", onPress: async () => {
    asking = true; draw();
    try { const got = await lastOnline(c.life, visible().slice(0, ASK).map((m) => m.userId).filter((x) => !seen.has(x))); for (const [k, v] of got) seen.set(k, v); note = seen.size ? "" : "Roblox did not share last-online times."; } catch (e) { note = sorry(e, "last-online times"); }
    asking = false; draw();
  } });
  online.el.title = `When the first ${ASK} members shown were last online`;
  const save = button({ label: "Download CSV", size: "s", onPress: () => download(`roxtra-members-${c.gid}-${day(Date.now())}.csv`, membersCsv(visible(), seen)) });
  const say = h("p", { class: "small muted say", role: "status" }), lost = h("div"), scroller = h("div", { class: "scroll" });
  /** The same object while nothing about it changed, so the table leaves the drawn row alone. */
  const row = (m: Member): Row => { const old = drawn.get(m.userId), now = { m, seen: seen.get(m.userId), picked: picked.has(m.userId) }; if (old && old.m === m && old.seen === now.seen && old.picked === now.picked) return old; drawn.set(m.userId, now); return now; };
  const grid = table<Row>({ label: "Members", items: [], key: (r) => String(r.m.userId), rowHeight: 52, scroller, signal: c.life.signal, columns: [
    ...(bulk ? [{ label: "", width: "52px", cell: (r: Row) => checkbox({ label: `Select ${r.m.username}`, hideLabel: true, checked: r.picked, disabled: !may(r.m), onChange: (on) => { if (on) picked.add(r.m.userId); else picked.delete(r.m.userId); bulk.draw(); } }).el }] : []),
    { label: "Member", width: "2fr", cell: (r) => person(c.life, r.m) }, { label: "Role", width: "1.2fr", cell: (r) => r.m.role }, { label: "Rank", width: "72px", num: true, cell: (r) => String(r.m.rank) },
    { label: "Last online", width: "180px", cell: (r) => dateTime(r.seen) }, { label: "User ID", width: "120px", num: true, cell: (r) => String(r.m.userId) }] });
  scroller.append(grid.el);
  let may0 = "";
  function draw(): void {
    const v = visible(), now = `${bulk?.on()}`, none = !!list.error && !list.all.length;
    say.hidden = scroller.hidden = none;
    lost.replaceChildren(...(none ? [failed(sorry(list.error, "the members"), list.error, () => { void list.load(1); })] : []));
    if (now !== may0) { may0 = now; drawn.clear(); } // every tick box changes
    grid.items(v.map(row));
    say.textContent = list.error ? sorry(list.error, "the members") : list.busy ? `Loading… ${many(list.all.length, "member")}` : `${number(v.length)} shown of ${number(list.all.length)} loaded.${list.more ? "" : " That is every member in this view."} Roblox does not tell when someone joined.${note && ` ${note}`}`;
    const busy = list.busy || !!bulk?.running();
    more.set({ disabled: busy || !list.more }); every.set({ disabled: busy || !list.more }); stop.el.hidden = !list.busy; rolePick.set({ disabled: !!bulk?.running() });
    save.set({ disabled: !v.length }); online.set({ disabled: busy || !v.length, busy: asking });
    bulk?.draw();
  }
  go();
  return h("div", null, h("div", { class: "bar" }, rolePick.el, h("div", { class: "grow" }, find.el), more.el, every.el, stop.el, online.el, save.el), bulk?.el, say, lost, scroller);
}
