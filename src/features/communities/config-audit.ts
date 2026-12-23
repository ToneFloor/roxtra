// The audit log: one kind of action, words, dates, how often each happened, CSV.
import { h } from "../../core";
import { dateTime, number } from "../../core/format";
import { button } from "../../ui";
import { select } from "../../ui/float.shared";
import { chip, failed } from "../../ui/flow.shared";
import { searchField, textField } from "../../ui/forms.shared";
import { table } from "../../ui/list.shared";
import { auditPage, sorry } from "./api";
import { auditCsv, counts, filterAudit, parseAudit, typeLabel, TYPES, type Entry } from "./audit";
import type { Tools } from "./config-tabs";
import { day, download } from "./format";
import { pager } from "./pager";

const MANY = 10; // pages of 100
export async function audit(c: Tools): Promise<HTMLElement> {
  let type = "", q = "", from = "", to = "";
  const keys = new WeakMap<Entry, string>(); let n = 0;
  const key = (e: Entry) => { let k = keys.get(e); if (!k) keys.set(e, k = String(++n)); return k; }; // entries have no id of their own
  const list = pager<Entry>(c.life, { gap: 300, draw: () => draw(), read: parseAudit, add: (have, more) => [...have, ...more] });
  const visible = () => filterAudit(list.all, { q, from, to });
  const go = () => { const t = type; void list.restart((life, cursor) => auditPage(life, c.gid, t, cursor)); };
  const only = (t: string) => { type = t; kind.set({ value: t }); go(); };

  const kind = select({ label: "Action", size: "s", value: "", choices: [{ value: "", label: "All actions" }, ...TYPES.map((t) => ({ value: t as string, label: typeLabel(t) }))], onChange: only });
  const find = searchField({ label: "Search the audit log", size: "s", placeholder: "Who, what or details", onSearch: (v) => { q = v; draw(); } });
  const since = textField({ label: "From", size: "s", type: "date", onInput: (v) => { from = v; draw(); } }), until = textField({ label: "To", size: "s", type: "date", onInput: (v) => { to = v; draw(); } });
  const more = button({ label: "Load more", size: "s", onPress: () => { void list.load(1); } }), many = button({ label: `Load ${number(MANY * 100)}`, size: "s", onPress: () => { void list.load(MANY); } }), stop = button({ label: "Stop", size: "s", onPress: () => list.stop() });
  const save = button({ label: "Download CSV", size: "s", onPress: () => download(`roxtra-audit-log-${c.gid}-${day(Date.now())}.csv`, auditCsv(visible())) });
  const chips = h("div", { class: "chips" }), say = h("p", { class: "small muted say", role: "status" }), lost = h("div"), scroller = h("div", { class: "scroll" });
  const grid = table<Entry>({ label: "Audit log", items: [], key, rowHeight: 56, scroller, signal: c.life.signal, columns: [
    { label: "When", width: "180px", cell: (e) => dateTime(e.at) },
    { label: "Who", width: "1fr", cell: (e) => h("div", null, e.actorId ? h("a", { href: `/users/${e.actorId}/profile`, target: "_blank", rel: "noopener" }, e.actor || String(e.actorId)) : e.actor, h("div", { class: "small muted" }, e.actorRole)) },
    { label: "Action", width: "1fr", cell: (e) => typeLabel(e.type) }, { label: "Details", width: "2.4fr", cell: (e) => h("span", { title: e.text }, e.text) }] });
  scroller.append(grid.el);
  let shown = "";
  function draw(): void {
    const v = visible(), top = counts(v).slice(0, 8), sign = JSON.stringify(top), last = list.all.at(-1), none = !!list.error && !list.all.length;
    say.hidden = scroller.hidden = none;
    lost.replaceChildren(...(none ? [failed(sorry(list.error, "the audit log"), list.error, () => { void list.load(1); })] : []));
    grid.items(v);
    if (sign !== shown) { shown = sign; chips.replaceChildren(...top.map((x) => chip({ label: typeLabel(x.type), count: x.count, onPress: () => only(x.type) }).el)); }
    say.textContent = list.error ? sorry(list.error, "the audit log") : list.busy && !list.all.length ? "Loading…" : `${number(v.length)} shown of ${number(list.all.length)} loaded${last ? `, back to ${day(last.at)}` : ""}.${list.more ? "" : " That is the whole log for this filter."}`;
    more.set({ disabled: list.busy || !list.more }); many.set({ disabled: list.busy || !list.more }); stop.el.hidden = !list.busy; save.set({ disabled: !v.length });
  }
  go();
  return h("div", null, h("div", { class: "bar" }, kind.el, h("div", { class: "grow" }, find.el), since.el, until.el), h("div", { class: "bar mid" }, more.el, many.el, stop.el, h("span", { class: "grow" }), save.el), chips, say, lost, scroller);
}
