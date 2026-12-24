// Members: by role, search, last online, CSV. The bulk part is another file, loaded only when its setting is on.
import { h } from "../../core";
import { again } from "../../core/again";
import { dateTime, many, number } from "../../core/format";
import type { Life } from "../../core/net";
import { button } from "../../ui";
import { select } from "../../ui/float.shared";
import { failed, noMatch, skeleton, swap } from "../../ui/flow.shared";
import { checkbox, searchField } from "../../ui/forms.shared";
import { table } from "../../ui/list.shared";
import { lastOnline, readPage, roles as readRoles, sorry, usersUrl } from "./api";
import { loader } from "./config-list";
import { reread, type Tools } from "./config-tabs";
import { day, download } from "./format";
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
  const how = { gap: 250, draw: () => draw(), add: mergeMembers, read: (raw: unknown) => parseMembers(raw, roles.find((r) => r.id === roleId)) }, list = pager<Member>(c.life, how);
  const visible = () => filterMembers(list.all, { q, roleId });
  const go = () => { note = ""; picked.clear(); void list.restart(ask()); };
  const ask = () => { const id = roleId; return (life: Life, cursor: string) => readPage(life, usersUrl(c.gid, id), cursor, { private: true, maxAge: 0 }); }; // a run of a moment ago may have changed it

  const rights = c.page.get("groups.configBulk") && c.my && (c.my.changeRank || c.my.remove) ? c.my : null;
  const bulk = rights && (await import("./config-bulk")).bulkBar(c, rights, roles, { picked, all: () => list.all, shown: visible, draw: () => draw(), edit: (f) => list.edit(f) });

  const choices = () => [{ value: "0", label: "All roles (newest first)" }, ...roles.filter((r) => r.rank > 0).map((r) => ({ value: String(r.id), label: r.name, hint: number(r.members) }))];
  const rolePick = select({ label: "Role", size: "s", value: "0", choices: choices(), onChange: (v) => { roleId = Number(v); go(); } });
  late = () => { rolePick.set({ choices: choices() }); bulk?.roles(roles); };
  const find = searchField({ label: "Search members", size: "s", placeholder: "Name, username or ID", onSearch: (v) => { q = v; draw(); } });
  const loads = loader(list, "the members", `Load all (up to ${number(ALL * 100)})`, ALL);
  const online = button({ label: "Last online", size: "s", onPress: async () => {
    const of = roleId;
    let said = "";
    asking = true; draw();
    try { const got = await lastOnline(c.life, visible().slice(0, ASK).map((m) => m.userId).filter((x) => !seen.has(x))); for (const [k, v] of got) seen.set(k, v); if (!seen.size) said = "Roblox did not share last-online times."; } catch (e) { said = sorry(e, "last-online times"); }
    asking = false; if (of === roleId) note = said; // else it is about another list
    draw();
  } });
  online.el.title = `When the first ${ASK} members shown were last online`;
  const save = button({ label: "Download CSV", size: "s", onPress: () => download(`roxtra-members-${c.gid}-${day(Date.now())}.csv`, membersCsv(visible(), seen)) });
  const say = h("p", { class: "small muted say", role: "status" }), scroller = h("div", { class: "scroll" });
  /** The same object while nothing about it changed, so the table leaves the drawn row alone. */
  const row = (m: Member): Row => { const old = drawn.get(m.userId), now = { m, seen: seen.get(m.userId), picked: picked.has(m.userId) }; if (old && old.m === m && old.seen === now.seen && old.picked === now.picked) return old; drawn.set(m.userId, now); return now; };
  const grid = table<Row>({ label: "Members", items: [], key: (r) => String(r.m.userId), rowHeight: 52, scroller, signal: c.life.signal, columns: [
    ...(bulk ? [{ label: "", width: "52px", cell: (r: Row) => {
      const id = r.m.userId, no = bulk.why(r.m); // `r` may be from before a tick: `picked` knows, and the next draw() makes this row new
      return h("span", { title: no.charAt(0).toUpperCase() + no.slice(1) || null }, checkbox({ label: `Select ${r.m.username}`, hideLabel: true, checked: picked.has(id), disabled: !!no, onChange: (on) => { if (on) picked.add(id); else picked.delete(id); drawn.delete(id); bulk.draw(); } }).el);
    } }] : []),
    { label: "Member", width: "2fr", cell: (r) => person(c.life, r.m) }, { label: "Role", width: "1.2fr", cell: (r) => r.m.role }, { label: "Rank", width: "72px", num: true, cell: (r) => String(r.m.rank) },
    { label: "Last online", width: "180px", cell: (r) => dateTime(r.seen) }, { label: "User ID", width: "120px", num: true, cell: (r) => String(r.m.userId) }] });
  const none = noMatch();
  scroller.append(grid.el, none);
  let may0 = "";
  function draw(): void {
    const v = visible(), now = `${bulk?.on()}`, run = !!bulk?.running();
    say.hidden = scroller.hidden = !loads.draw(run);
    if (now !== may0) { may0 = now; drawn.clear(); } // every tick box changes
    grid.items(v.map(row)); none.hidden = !q || v.length > 0;
    say.textContent = list.error ? sorry(list.error, "the members") : list.busy ? `Loading… ${many(list.all.length, "member")}` : `${number(v.length)} shown of ${number(list.all.length)} loaded.${list.more ? "" : " That is every member in this view."} Roblox does not tell when someone joined.${note && ` ${note}`}`;
    rolePick.set({ disabled: run }); save.set({ disabled: !v.length }); online.set({ disabled: run || list.busy || !v.length, busy: asking });
    bulk?.draw();
  }
  go();
  c.renew(async () => {
    const free = () => !bulk?.running();
    if (!free() || list.busy) return false;
    const now = await readRoles(c.life, c.gid, 0), names = (l: readonly Role[]) => JSON.stringify(l.map((r) => [r.id, r.name, r.rank])), same = names(now) === names(roles);
    if (!free()) return false; // a run started meanwhile
    roles = now; rolePick.set({ choices: choices() });
    if (!same) bulk?.roles(roles); // a new number of members is no reason to fill its list again
    if (roleId && !roles.some((r) => r.id === roleId)) { roleId = 0; rolePick.set({ value: "0" }); go(); return true; } // the role is gone
    return reread(c.life, list, how, ask(), free, { picked, id: (m) => m.userId });
  });
  return h("div", null, h("div", { class: "bar" }, rolePick.el, h("div", { class: "grow" }, find.el), online.el, save.el), bulk?.el, say, loads.top, scroller, loads.foot);
}
