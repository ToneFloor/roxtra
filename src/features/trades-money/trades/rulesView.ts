// The tab "Rules" of the trade window: the limits as a form, and the log of what they said and did. It never sends anything to Roblox.
import { h } from "../../../core";
import { ago, dateTime, many, number } from "../../../core/format";
import { button, enter, exit, type Child } from "../../../ui";
import { badge, segments } from "../../../ui/flow.shared";
import { checkbox, textField } from "../../../ui/forms.shared";
import { confirm } from "../../../ui/window.shared";
import { automation, clearLog, saveRules, type AuditEntry, type Rules } from "./automation.shared";
import { AUDIT_CAP, parseIdList } from "./rules";
import { onTrades, signed, type View } from "./store.shared";

/** Entries drawn. Older ones are rarely looked for, and each one is a few elements. */
const SHOWN = 50;
const WORDS = new Map<string, string>([["would-decline", "Would decline"], ["would-cancel", "Would cancel"], ["declined", "Declined"], ["cancelled", "Canceled"], ["failed", "Failed"], ["unknown", "No clear answer"], ["skipped-projected", "Left alone (projected item)"], ["blocked", "Blocked"]]);
/** What makes a log entry that entry. Named, because Chrome's storage gives fields back in another order than they were written in. */
const MARKS = ["at", "tradeId", "mode", "outcome", "direction", "userId", "userName", "reasons", "delta", "percent", "giveValue", "receiveValue", "error"] satisfies (keyof AuditEntry)[];
const SAVED = "Saved. Every loaded trade is now judged again.", WRONG = "Nothing was saved. Correct the marked fields first.";

/** Joining makes an empty text of null, which is what a limit that is off looks like. */
const typed = (...parts: (string | number | null)[]): string => parts.join(", ");
/** The rules the way the form holds them: ticks and the mode as they are, all else as text. The two whitelists share one field. */
const shown = ({ whitelistIds, whitelistNames, lossMode, skipProjected, autoDeclineInbound, autoCancelOutbound, ...r }: Rules) => ({
  lossMode: lossMode as string, skipProjected, autoDeclineInbound, autoCancelOutbound,
  maxLossPct: typed(r.maxLossPct), maxLossRobux: typed(r.maxLossRobux), minGainPct: typed(r.minGainPct), minRap: typed(r.minRap), maxRobuxDemanded: typed(r.maxRobuxDemanded),
  protectedAssetIds: typed(...r.protectedAssetIds), blockedUserIds: typed(...r.blockedUserIds), whitelist: typed(...whitelistIds, ...whitelistNames),
});
type Form = ReturnType<typeof shown>;
type Name = keyof Form;
type Value = string | boolean;
/** `wrong`: marks what can't be saved, and says whether there is any. */
type Field = { get(): Value; fill(v: Value): void; wrong?(): boolean; focus?(): void };

const badNumber = (v: string) => (v && !Number.isFinite(Number(v)) ? "Enter a plain number, like 10 or 2.5" : null);
const badIds = (v: string) => (v.split(/[\s,;]+/).some((x) => x && !parseIdList(x).length) ? "Only IDs, which are whole numbers, with commas between" : null);
/** Can't match anybody, but may be saved already: said, not refused. */
const oddNames = (v: string) => { const odd = v.split(",").map((x) => x.replace(/^[@\s]+/, "").trim()).find((x) => /\W/.test(x)); return odd ? `"${odd}" ${/\s/.test(odd) ? "has a space in it" : "can't be a user name or ID"}, so it matches nobody. Is a comma missing?` : null; };

const GRID = "display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));column-gap:12px";
/** Label, input and error each in a row shared with the neighbour: a label that wraps moves both inputs. */
const CELL = "display:grid;grid-row:span 3;grid-template-rows:subgrid;align-items:end;margin-bottom:12px";
const PART = "display:grid;gap:12px;margin-bottom:24px";
const small = (...text: Child[]) => h("p", { class: "small muted" }, ...text);

export function rulesView(view: View, live: () => boolean): HTMLElement {
  const start = automation.now?.rules;
  if (!start) { // no form: saving it would write empty rules over the real ones
    const why = automation.error || "Roxtra has not read your saved rules yet.";
    return h("p", { role: "alert" }, why);
  }

  // ── the form ──
  /** What each field last showed as saved. */
  const was: Form = shown(start), fields = {} as Record<Name, Field>, all = Object.keys(was) as Name[];
  let busy = false, told = "";
  const read = () => Object.fromEntries(all.map((k) => [k, fields[k].get()])) as Form;
  const dirty = () => all.some((k) => fields[k].get() !== was[k]);
  const line = h("p", { class: "small muted", role: "status", style: "flex:1 1 160px" });
  const say = () => { const text = told || (dirty() && !busy ? "Not saved yet." : ""); if (line.textContent !== text) line.textContent = text; };
  /** The kit may tell of typing only after it was saved: that changes nothing. */
  const edited = () => { if (told !== SAVED || dirty()) told = ""; say(); };

  const text = (name: Name, label: string, check: (v: string) => string | null, o: { placeholder: string; type?: "number"; soft?: true }): HTMLElement => {
    const mark = (v: string) => { const error = check(v.trim()); f.set({ error }); return !!error; };
    const f = textField({ label, placeholder: o.placeholder, ...(o.type && { type: o.type }), value: String(was[name]),
      onInput: (v) => { mark(/^\s*-?\.?\s*$/.test(v) ? "" : v); edited(); } }); // "-" may become -5: Save looks again
    f.input.dataset.rule = name;
    mark(f.input.value);
    fields[name] = { get: () => f.input.value.trim(), fill: (v) => { f.set({ value: String(v) }); mark(String(v)); }, wrong: () => mark(f.input.value) && !o.soft, focus: () => f.input.focus() };
    return f.el;
  };
  const limit = (name: Name, label: string) => { const el = text(name, label, badNumber, { type: "number", placeholder: "Off" }); el.style.cssText = CELL; return el; };
  const tick = (name: Name, label: string) => {
    let on = was[name] === true;
    const c = checkbox({ label, checked: on, onChange: (v) => { on = v; edited(); } });
    c.el.dataset.rule = name;
    fields[name] = { get: () => on, fill: (v) => { on = v === true; c.set({ checked: on }); } };
    return h("div", null, c.el);
  };
  const mode = () => {
    let now = was.lossMode;
    const s = segments({ label: "When a loss is flagged", value: now, choices: [{ value: "either", label: "Either limit" }, { value: "both", label: "Both limits" }], onChange: (v) => { now = v; edited(); } });
    s.el.dataset.rule = "lossMode";
    fields.lossMode = { get: () => now, fill: (v) => { now = String(v); s.set({ value: now }); } };
    return h("div", null, s.el);
  };

  /** Shows what is saved now, where nothing was changed here. A field with the user's own text keeps it, and what it was changed from. */
  const take = () => {
    if (busy || !automation.now) return;
    const next = shown(automation.now.rules);
    for (const k of all) {
      const at = fields[k].get();
      if (was[k] === next[k] || (at !== was[k] && at !== next[k])) continue;
      if (at !== next[k]) fields[k].fill(next[k]);
      Object.assign(was, { [k]: next[k] });
    }
  };
  const save = async () => {
    if (busy) return;
    const wrong = (Object.keys(fields) as Name[]).filter((k) => fields[k].wrong?.());
    if (wrong.length) { told = WRONG; say(); fields[wrong[0]!].focus?.(); return; }
    const sent = read();
    busy = true; told = ""; ok.set({ busy: true }); say();
    try {
      await saveRules(sent, { ...was });
      const next = automation.now && shown(automation.now.rules);
      for (const k of all) {
        const kept = fields[k].get() !== sent[k]; // typed meanwhile: it now differs from what was sent, not from what stood there before
        if (!kept && next) fields[k].fill(next[k]);
        Object.assign(was, { [k]: kept || !next ? sent[k] : next[k] });
      }
      told = dirty() ? "Saved, but what you changed meanwhile is not saved yet." : SAVED;
    } catch { told = "Couldn't save. Your old rules still hold, and what you typed is still here."; }
    busy = false; ok.set({ busy: false }); take(); say();
  };
  const ok = button({ label: "Save rules", kind: "primary", onPress: () => void save() });
  ok.el.dataset.do = "save";

  // ── the log ──
  const entries = h("div"), none = h("p", { class: "muted", hidden: true }, "Nothing yet. A trade that breaks one of your rules will show up here."), more = small(`Only the newest ${SHOWN} are shown.`), count = h("span", { class: "small muted" });
  const trouble = h("p", { class: "small", role: "alert", style: "color:var(--rx-neg)" });
  let drawn = new Map<string, { el: HTMLElement; time: HTMLElement; at: string }>(), last: AuditEntry[] | null = null, asking = false;
  const detail = (text: string, color?: string) => text !== "" && h("div", { class: "small", style: color && `color:${color}` }, text);
  const row = (e: AuditEntry) => {
    const id = typeof e.userId === "number" ? e.userId : null, name = String(e.userName || (id ? `User ${id}` : "unknown user")), time = h("span", { class: "small muted", title: dateTime(e.at) }, ago(e.at));
    const el = h("div", { "data-audit": e.tradeId, "data-outcome": e.outcome, style: "display:grid;gap:4px;padding:12px 0;border-top:1px solid var(--rx-line);overflow-wrap:anywhere" },
      h("div", { style: "display:flex;justify-content:space-between;gap:8px" }, h("span", null, h("b", null, WORDS.get(e.outcome) ?? String(e.outcome)), e.mode === "dry-run" && h("span", { class: "muted" }, " (dry run)")), h("span", { style: "flex:none" }, time)),
      h("div", null, e.direction === "outbound" ? "To " : "From ", id ? h("a", { href: `/users/${id}/profile`, target: "_blank", rel: "noopener", style: "color:var(--rx-link)" }, name) : name, h("span", { class: "muted" }, ` #${e.tradeId}`)),
      typeof e.delta === "number" && h("div", { class: "num" }, signed(e.delta, typeof e.percent === "number" ? e.percent : null)),
      detail(e.reasons.join("; ")), detail(String(e.error || ""), "var(--rx-neg)"));
    return { el, time, at: e.at };
  };
  const drawLog = () => {
    const log = automation.now?.audit;
    if (!log) return;
    for (const { time, at } of drawn.values()) { const text = ago(at); if (time.textContent !== text) time.textContent = text; }
    if (log === last) return;
    const first = !last, next: typeof drawn = new Map();
    last = log;
    let below: Element | null = null; // from the oldest up: what stays never moves, so focus stays too
    for (const e of log.slice(0, SHOWN).reverse()) {
      let key = JSON.stringify(e, MARKS);
      while (next.has(key)) key += "+"; // the same thing twice in one millisecond
      const old = drawn.get(key), r = old ?? row(e);
      next.set(key, r); drawn.delete(key);
      if (!old) { entries.insertBefore(r.el, below); if (!first) void enter(r.el, { from: "up" }); }
      below = r.el;
    }
    const gone = [...drawn.values()].map(({ el }) => (log.length ? el.remove() : exit(el, { to: "fade" })));
    drawn = next;
    count.textContent = `${many(log.length, "entry", "entries")}, at most ${number(AUDIT_CAP)} are kept`;
    wipe.el.hidden = !log.length; more.hidden = log.length <= SHOWN;
    if (log.length) none.hidden = true; else void Promise.all(gone).then(() => { if (!drawn.size) none.hidden = false; });
  };
  const empty = async () => {
    if (asking) return;
    asking = true; trouble.textContent = "";
    try {
      if (!await confirm({ title: "Clear the log?", confirm: "Clear log", danger: true, signal: view.signal, body: h("p", null, "Every entry is deleted, and this can't be undone. Your rules stay. Trades that still break a rule may be listed again.") }) || view.signal.aborted) return;
      wipe.set({ busy: true });
      await clearLog();
    } catch { trouble.textContent = "Couldn't clear the log. Nothing was deleted."; } finally { asking = false; wipe.set({ busy: false }); }
  };
  const wipe = button({ label: "Clear log", size: "s", onPress: () => void empty() });
  wipe.el.dataset.do = "clear";

  // ── all of it ──
  const state = h("div", { style: "display:flex;gap:8px;align-items:baseline;margin-bottom:24px" });
  let isLive: boolean | null = null;
  const draw = () => {
    if (live() !== isLive) {
      isLive = live();
      state.replaceChildren(badge(isLive ? "Live" : "Dry run", { tone: isLive ? "warn" : "neutral" }), h("p", { class: "small" }, isLive ? "Flagged trades can be declined or canceled, but only after you agree to a list of them." : "Trades that break a rule are flagged and logged. Nothing is declined or canceled."));
    }
    take(); say(); drawLog();
  };
  const el = h("div", null, state,
    h("div", { style: PART }, h("h3", null, "Limits"),
      h("div", { style: GRID }, limit("maxLossPct", "Biggest loss you accept (%)"), limit("maxLossRobux", "Flag a loss of this much or more (Robux)"), limit("minGainPct", "Smallest gain you accept (%)"), limit("minRap", "Least RAP you receive (Robux)"), limit("maxRobuxDemanded", "Most Robux you give")),
      small("An empty field is off. A smallest gain of 0 flags every loss, -10 allows a loss of up to 10%."),
      h("p", { style: "color:var(--rx-text-strong);font-weight:600" }, "Flag a loss that crosses"), mode(), small("This only matters when both loss limits are set.")),
    h("div", { style: PART }, h("h3", null, "People and items"),
      text("protectedAssetIds", "Items you never give away", badIds, { placeholder: "Item IDs, with commas between" }), small("Bundles are not covered."),
      text("blockedUserIds", "Always flag trades with these users", badIds, { placeholder: "User IDs, with commas between" }),
      text("whitelist", "Whitelist: never check trades with these users", oddNames, { placeholder: "User names or IDs, with commas between", soft: true }), small("User names, not display names. The whitelist beats every other rule.")),
    h("div", { style: PART }, h("h3", null, "What is checked"), tick("autoDeclineInbound", "Check trades you receive"), tick("autoCancelOutbound", "Check trades you sent"), tick("skipProjected", "Leave a loss alone when you would receive a projected item")),
    h("div", { style: "display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-bottom:32px" }, ok.el, line),
    h("div", { style: "display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:32px;margin-bottom:8px" }, h("div", null, h("h3", null, "Log"), count), wipe.el),
    trouble, none, entries, more);
  el.addEventListener("focusout", () => { take(); say(); }); // text put back to what stood there, while another tab saved something else
  onTrades(view, draw);
  draw();
  return el;
}
