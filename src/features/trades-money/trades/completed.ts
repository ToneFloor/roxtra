// The Completed tab: the running total, when trades were completed, and the items in them.
// Found dates are kept per account. Order of the sources: see dates.ts.
import { h } from "../../../core";
import { button, enter, mask, real, tip } from "../../../ui";
import { disclosure } from "../../../ui/flow.shared";
import { thumb } from "../../../core/lookups";
import { change, saved } from "../saved";
import { inboxPage, tradeRobuxPage } from "./api";
import { capDates, parseDates, type CompletedDate } from "./dates";
import { recentItems, type SeenItem } from "./filter";
import { dateFinder, inTurn } from "./finddates";
import { history, sparkPath, tally } from "./history";
import { changed, isAbort, myId, prices, robux, signed, statusOf, verdict, who, type Trade, type View } from "./store.shared";

const KEY = "roxtra.tradeDates", W = 336, H = 56;
/** null: looked for and not there. Missing: not looked for. */
export const dates = new Map<number, CompletedDate | null>();
let busy = false, says = "";

export async function load(view: View): Promise<void> {
  if (!view.get("trades.completedDate")) return;
  const uid = await who(view);
  if (uid) for (const [id, d] of Object.entries(parseDates(await saved(uid, KEY, "td").catch(() => undefined)))) if (!dates.has(Number(id))) dates.set(Number(id), d);
}

async function findAll(view: View, list: Trade[]): Promise<void> {
  const uid = myId(), found: Record<string, CompletedDate> = {}, todo = inTurn(list.filter((t) => !dates.get(t.id)));
  if (busy || !uid || !todo.length) return;
  busy = true; says = "Reading your Roblox inbox…"; changed();
  const find = dateFinder({ inbox: (n) => inboxPage(view, n), robux: (cursor) => tradeRobuxPage(view, uid, cursor) },
    list.flatMap((t) => { const d = dates.get(t.id); return d ? [{ user: t.user.id, sent: Date.parse(t.created), completed: d.completed }] : []; }));
  let problem = "";
  try {
    for (const [i, t] of todo.entries()) {
      const d = await find(t);
      if (d !== undefined) dates.set(t.id, d);
      if (d) found[t.id] = d;
      says = `Looking: ${i + 1} of ${todo.length}`; changed();
    }
  } catch (e) { problem = isAbort(e) ? "Stopped." : statusOf(e) === 429 ? "Roblox is limiting this. Try again in a minute." : "Couldn't read your Roblox inbox and Robux records."; }
  const n = Object.keys(found).length;
  if (n) await change(uid, KEY, parseDates, (have) => capDates({ ...have, ...found }), "td").catch(() => { problem ||= "The dates couldn't be saved, so they are only here for now."; });
  says = [`Found ${n} of ${todo.length}.`, problem].filter(Boolean).join(" ");
  busy = false; changed();
}

const NS = "http://www.w3.org/2000/svg";
function line(rows: Trade[], view: View): Element | null {
  const points = rows.map((t) => { const s = verdict(view, t.shown); return { id: t.id, at: t.created, diff: s && s.verdict !== "unknown" ? s.diff : null, partner: t.user.displayName || t.user.name }; });
  const x = history(points), { d, zero } = sparkPath(x.series, W, H);
  if (!d) return null;
  const svg = document.createElementNS(NS, "svg"), part = (tag: string, a: Record<string, string>) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); svg.append(e); };
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Running total by the day trades were sent, now ${signed(x.net, null)}`, style: "display:block;width:100%;height:56px;overflow:visible;margin:8px 0" })) svg.setAttribute(k, v);
  part("path", { d: `M0 ${zero}H${W}`, stroke: "var(--rx-line-strong)", "stroke-dasharray": "3 4", fill: "none" });
  part("path", { d, stroke: x.net < 0 ? "var(--rx-neg)" : "var(--rx-pos)", "stroke-width": "2", "stroke-linejoin": "round", fill: "none", "vector-effect": "non-scaling-stroke" });
  const best = (p: typeof x.best) => p && `${signed(p.diff ?? 0, null)} with ${p.partner}`;
  return h("div", null, svg, h("p", { class: "small muted" }, `Best: ${best(x.best) ?? "none"}. Worst: ${best(x.worst) ?? "none"}. In the order you sent them.`));
}

const drawn = new WeakMap<HTMLElement, string>();
/** Draws into `box` when something changed. `filter`: show the trades with this item. */
export function paint(box: HTMLElement, rows: Trade[], view: View, filter: (q: string) => void): void {
  const t = tally(rows.map((r) => verdict(view, r.shown))), missing = rows.filter((r) => !dates.get(r.id)).length, loaded = rows.filter((r) => r.shown);
  const now = JSON.stringify([t, missing, busy, says, rows.length]);
  if (drawn.get(box) === now) return;
  const first = !drawn.has(box);
  drawn.set(box, now);
  if (!t.count) { box.replaceChildren(); return; }
  const value = prices(view).basis === "value";
  const items = (title: string, list: SeenItem[]) => h("div", null, h("p", { class: "small muted" }, title), list.length ? h("div", { style: "display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 12px" }, list.map((i) => {
    const pic = h("img", { alt: "", width: 24, height: 24, style: "border-radius:var(--rx-r1);background:var(--rx-surface-3)" });
    void thumb(view, "assets", i.assetId).then((u) => { if (u) pic.src = u; }).catch(() => undefined);
    const b = h("button", { type: "button", "data-asset": i.assetId, style: "display:flex;align-items:center;gap:6px;max-width:100%;padding:3px 8px 3px 3px;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:none;color:var(--rx-text);cursor:pointer;font-size:12px" }, pic,
      h("span", { style: "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px" }, `${i.name}${i.count > 1 ? ` ×${i.count}` : ""}`));
    b.addEventListener("click", (e) => { if (real(e)) filter(i.name); });
    return tip(b, "trades", `${i.name}${i.rap ? `, RAP ${robux(i.rap)}` : ""}. Show its trades`);
  })) : h("p", { class: "small" }, "None in the loaded trades."));
  const recent = () => { const r = recentItems(loaded.map((x) => ({ detail: x.shown!, created: x.created })), myId()); return [items("You gave", r.gave), items("You received", r.got)]; };
  box.replaceChildren(
    mask(h("div", { "data-total": t.total }, h("h2", { class: `num ${t.total > 0 ? "win" : t.total < 0 ? "loss" : ""}` }, signed(t.total, null)),
      h("p", { class: "small" }, `Win ${t.wins} · Fair ${t.fair} · Loss ${t.losses}${t.unknown ? ` · Can't tell ${t.unknown}` : ""} (${t.count} loaded)`), line(rows, view),
      h("p", { class: "small muted" }, `At today's ${value ? "Rolimons Value, or RAP where there is none" : "RAP"}, not the prices of that day.`)), "robux"),
    view.get("trades.completedDate") ? h("div", { style: "display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px" }, missing || busy ? button({ label: `Find completed dates (${missing})`, size: "s", busy, onPress: () => void findAll(view, rows) }).el : null, h("span", { class: "small muted", role: "status" }, says)) : "",
    view.get("trades.recentItems") && loaded.length ? disclosure({ label: "Recent trade items", open: recentOpen, onToggle: (o) => { recentOpen = o; }, body: recent }).el : "");
  if (first) void enter(box, { from: "fade" });
}
let recentOpen = false;
