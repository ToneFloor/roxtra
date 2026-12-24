// The audit log: one kind of action, words, dates, how often each happened, CSV.
import { h } from "../../core";
import { dateTime, number } from "../../core/format";
import type { Life } from "../../core/net";
import { button } from "../../ui";
import { select } from "../../ui/float.shared";
import { chip, noMatch } from "../../ui/flow.shared";
import { searchField, textField } from "../../ui/forms.shared";
import { table } from "../../ui/list.shared";
import { auditPage, sorry } from "./api";
import { auditCsv, counts, filterAudit, parseAudit, typeLabel, TYPES, type Entry } from "./audit";
import { loader } from "./config-list";
import { reread, type Tools } from "./config-tabs";
import { day, download } from "./format";
import { pager } from "./pager";

const MANY = 10; // pages of 100
export async function audit(c: Tools): Promise<HTMLElement> {
  let type = "", q = "", from = "", to = "";
  const keys = new WeakMap<Entry, string>(); let n = 0;
  const key = (e: Entry) => { let k = keys.get(e); if (!k) keys.set(e, k = String(++n)); return k; }; // entries have no id of their own
  const how = { gap: 300, draw: () => draw(), read: parseAudit, add: (have: readonly Entry[], more: Entry[]) => [...have, ...more] }, list = pager<Entry>(c.life, how);
  const visible = () => filterAudit(list.all, { q, from, to });
  const ask = (maxAge?: number) => { const of = type; return (life: Life, cursor: string) => auditPage(life, c.gid, of, cursor, maxAge); }, go = () => { void list.restart(ask()); };
  const only = (t: string) => { type = t; kind.set({ value: t }); go(); };

  const kind = select({ label: "Action", size: "s", value: "", choices: [{ value: "", label: "All actions" }, ...TYPES.map((t) => ({ value: t as string, label: typeLabel(t) }))], onChange: only });
  const find = searchField({ label: "Search the audit log", size: "s", placeholder: "Who, what or details", onSearch: (v) => { q = v; draw(); } });
  const since = textField({ label: "From", size: "s", type: "date", onInput: (v) => { from = v; draw(); } }), until = textField({ label: "To", size: "s", type: "date", onInput: (v) => { to = v; draw(); } });
  const loads = loader(list, "the audit log", `Load ${number(MANY * 100)}`, MANY);
  const save = button({ label: "Download CSV", size: "s", onPress: () => download(`roxtra-audit-log-${c.gid}-${day(Date.now())}.csv`, auditCsv(visible())) });
  const chips = h("div", { class: "chips" }), say = h("p", { class: "small muted say", role: "status" }), scroller = h("div", { class: "scroll" });
  const grid = table<Entry>({ label: "Audit log", items: [], key, rowHeight: 56, scroller, signal: c.life.signal, columns: [
    { label: "When", width: "180px", cell: (e) => dateTime(e.at) },
    { label: "Who", width: "1fr", cell: (e) => h("div", null, e.actorId ? h("a", { href: `/users/${e.actorId}/profile`, target: "_blank", rel: "noopener" }, e.actor || String(e.actorId)) : e.actor, h("div", { class: "small muted" }, e.actorRole)) },
    { label: "Action", width: "1fr", cell: (e) => typeLabel(e.type) }, { label: "Details", width: "2.4fr", cell: (e) => h("span", { title: e.text }, e.text) }] });
  const none = noMatch(() => { q = from = to = ""; for (const f of [find, since, until]) f.set({ value: "" }); if (type) only(""); else draw(); });
  scroller.append(grid.el, none);
  let shown = "";
  function draw(): void {
    const v = visible(), top = counts(v).slice(0, 8), sign = JSON.stringify(top), last = list.all.at(-1);
    say.hidden = scroller.hidden = !loads.draw();
    grid.items(v); none.hidden = v.length > 0 || !(q || from || to || type);
    if (sign !== shown) { shown = sign; chips.replaceChildren(...top.map((x) => chip({ label: typeLabel(x.type), count: x.count, onPress: () => only(x.type) }).el)); }
    say.textContent = list.error ? sorry(list.error, "the audit log") : `${number(v.length)} shown of ${number(list.all.length)} loaded${last ? `, back to ${day(last.at)}` : ""}.${list.more ? "" : " That is the whole log for this filter."}`;
    save.set({ disabled: !v.length });
  }
  go();
  c.renew(() => reread(c.life, list, how, ask(0)));
  return h("div", null, h("div", { class: "bar" }, kind.el, h("div", { class: "grow" }, find.el), since.el, until.el, save.el), chips, say, loads.top, scroller, loads.foot);
}
