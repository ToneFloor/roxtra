// The Rules tab: which trades to flag, and the log of what the rules said and did. Rules follow RoGold 2.1.2 (Alrovi ApS), see rules.ts.
import { h } from "../../../core";
import { button, enter, exit, type Child } from "../../../ui";
import { badge, segments } from "../../../ui/flow.shared";
import { textField, toggle } from "../../../ui/forms.shared";
import { confirm } from "../../../ui/window.shared";
import { automation, clearLog, saveRules, timeAgo, type AuditEntry, type Rules } from "./automation.shared";
import { onTrades, signed, type View } from "./store.shared";

const LABEL: Record<AuditEntry["outcome"], string> = { "would-decline": "Would decline", "would-cancel": "Would cancel", declined: "Declined", cancelled: "Cancelled", failed: "Failed", "skipped-projected": "Left alone (projected)", blocked: "Blocked" };
const SHOWN = 50;
const NUMBERS = [["minGainPct", "Smallest gain, %"], ["maxLossPct", "Biggest loss, %"], ["minRap", "Least RAP you receive"], ["maxRobuxDemanded", "Most Robux you pay"], ["maxLossRobux", "Loss of this many Robux or more"]] as const;

function entry(e: AuditEntry): HTMLElement {
  const at = Date.parse(e.at), out = e.direction === "outbound", who = e.userName || "?";
  return h("li", { style: "padding:8px 0;border-top:1px solid var(--rx-line)", "data-audit": e.tradeId, "data-outcome": e.outcome },
    h("div", null, h("b", null, LABEL[e.outcome] ?? e.outcome), ` ${out ? "to" : "from"} `, e.userId ? h("a", { href: `/users/${e.userId}/profile`, target: "_blank", rel: "noopener", style: "color:var(--rx-link)" }, who) : who, h("span", { class: "muted" }, ` #${e.tradeId}`), e.delta !== null && e.delta !== undefined ? h("span", { class: "num" }, ` ${signed(e.delta, e.percent ?? null)}`) : null),
    h("div", { class: "small" }, e.reasons.join("; ")), e.error ? h("div", { class: "small", style: "color:var(--rx-neg)" }, e.error) : null,
    h("div", { class: "small muted", title: Number.isNaN(at) ? "" : new Date(at).toLocaleString() }, [e.mode === "dry-run" ? "Dry run" : "", Number.isNaN(at) ? "" : timeAgo(at)].filter(Boolean).join(", ")));
}

export function rulesView(view: View, live: boolean): HTMLElement {
  if (!automation.now) return h("p", { role: "alert" }, automation.error || "Your rules are not loaded yet. Open this tab again in a moment.");
  const r = automation.now.rules, text = (v: number | null) => (v === null ? "" : String(v)), form: Record<string, unknown> = { lossMode: r.lossMode, autoDeclineInbound: r.autoDeclineInbound, autoCancelOutbound: r.autoCancelOutbound, skipProjected: r.skipProjected };
  const says = h("span", { class: "small", role: "status" }), fields = new Map<string, ReturnType<typeof textField>>();
  const field = (name: string, label: string, value: string, placeholder: string, number = false) => {
    const f = textField({ label, value, placeholder, onInput: (v) => { form[name] = v.trim(); f.set({ error: number && v.trim() && !Number.isFinite(Number(v)) ? "Numbers only" : null }); says.textContent = "Not saved yet"; } });
    if (number) f.input.inputMode = "decimal";
    form[name] = value; fields.set(name, f);
    return f.el;
  };
  const flip = (name: keyof Rules, label: string) => toggle({ label, checked: r[name] === true, onChange: (on) => { form[name] = on; says.textContent = "Not saved yet"; } }).el;
  const save = button({ label: "Save rules", kind: "primary", onPress: async () => {
    if (NUMBERS.some(([n]) => form[n] && !Number.isFinite(Number(form[n])))) { says.textContent = "Fix the numbers first."; return; }
    save.set({ busy: true });
    try { await saveRules(form); says.textContent = "Saved. Loaded trades are checked again."; } catch { says.textContent = "Could not save. Your old rules are still there."; }
    save.set({ busy: false });
  } });
  const log = h("ul", { style: "list-style:none;margin:0;padding:0" }), title = h("h3"), clear = button({ label: "Clear log", kind: "quiet", size: "s", onPress: async () => {
    if (!await confirm({ title: "Clear the log?", body: "This erases what the rules said and did. Your rules stay. It can't be undone.", confirm: "Clear", danger: true })) return;
    try { await clearLog(); } catch { says.textContent = "The log could not be cleared."; }
  } });
  let was: readonly AuditEntry[] | null = null;
  const drawLog = () => {
    const all = automation.now?.audit ?? [];
    if (all === was) return;
    const first = was === null, before = was?.length ?? 0;
    was = all;
    title.textContent = `Log (${all.length} of 200)`; clear.el.hidden = !all.length;
    if (!all.length && before) { for (const li of [...log.children]) void exit(li as HTMLElement); return; }
    log.replaceChildren(...all.length ? all.slice(0, SHOWN).map(entry) : [h("li", { class: "muted" }, "Nothing yet. A trade that breaks a rule shows up here.")], ...all.length > SHOWN ? [h("li", { class: "small muted" }, `The newest ${SHOWN} are shown.`)] : []);
    if (!first && all.length > before && log.firstElementChild) void enter(log.firstElementChild as HTMLElement, { from: "up" });
  };
  onTrades(view, drawLog); drawLog();
  const group = (name: string, ...kids: Child[]) => h("section", { style: "display:grid;gap:12px;margin-top:24px" }, h("h3", null, name), kids);
  return h("div", null,
    h("div", { style: "display:flex;gap:8px;align-items:center" }, badge(live ? "Live" : "Dry run", { tone: live ? "warn" : "neutral" }), h("span", { class: "small muted" }, live ? "Nothing happens until you confirm a list." : "Trades are flagged and logged, never declined.")),
    group("Flag a trade when", h("div", { style: "display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:end" }, NUMBERS.map(([n, l]) => field(n, l, text(r[n]), "Off", true))),
      h("div", null, h("p", { class: "small muted", style: "margin-bottom:4px" }, "With both loss limits set, flag when"), segments({ label: "Loss limits", value: r.lossMode, choices: [{ value: "either", label: "Either is crossed" }, { value: "both", label: "Both are" }], onChange: (v) => { form.lossMode = v; says.textContent = "Not saved yet"; } }).el),
      field("blockedUserIds", "Always flag these user ids", r.blockedUserIds.join(", "), "None"), field("protectedAssetIds", "Never give away these item ids", r.protectedAssetIds.join(", "), "None"), field("whitelist", "Never judge these people (names or ids)", [...r.whitelistIds, ...r.whitelistNames].join(", "), "None")),
    group("Where", flip("autoDeclineInbound", "Incoming trades"), flip("autoCancelOutbound", "Outgoing trades that went bad"), flip("skipProjected", "Leave it alone when I would receive a projected item")),
    h("div", { style: "display:flex;gap:12px;align-items:center;margin-top:24px" }, save.el, says),
    h("section", { style: "margin-top:32px" }, h("div", { style: "display:flex;justify-content:space-between;align-items:center;min-height:32px;margin-bottom:8px" }, title, clear.el), log));
}
