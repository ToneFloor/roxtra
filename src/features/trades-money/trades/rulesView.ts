// The Rules tab: which trades to flag, and the log of what the rules said and did. Rules follow RoGold 2.1.2 (Alrovi ApS), see rules.ts.
import { h } from "../../../core";
import { ago, dateTime } from "../../../core/format";
import { button, enter, exit, type Child } from "../../../ui";
import { badge, segments } from "../../../ui/flow.shared";
import { checkbox, textField } from "../../../ui/forms.shared";
import { confirm } from "../../../ui/window.shared";
import { automation, clearLog, saveRules, type AuditEntry, type Rules } from "./automation.shared";
import { onTrades, signed, type View } from "./store.shared";

const LABEL: Record<AuditEntry["outcome"], string> = { "would-decline": "Would decline", "would-cancel": "Would cancel", declined: "Declined", cancelled: "Canceled", failed: "Failed", "skipped-projected": "Left alone (projected)", blocked: "Blocked" };
const SHOWN = 50;
const NUMBERS = [["minGainPct", "Smallest gain, %"], ["maxLossPct", "Biggest loss, %"], ["minRap", "Least RAP you receive"], ["maxRobuxDemanded", "Most Robux you pay"], ["maxLossRobux", "Loss of this many Robux or more"]] as const;

function entry(e: AuditEntry): HTMLElement {
  const at = Date.parse(e.at), out = e.direction === "outbound", who = e.userName || "?";
  return h("li", { style: "padding:8px 0;border-top:1px solid var(--rx-line)", "data-audit": e.tradeId, "data-outcome": e.outcome },
    h("div", null, h("b", null, LABEL[e.outcome] ?? e.outcome), ` ${out ? "to" : "from"} `, e.userId ? h("a", { href: `/users/${e.userId}/profile`, target: "_blank", rel: "noopener", style: "color:var(--rx-link)" }, who) : who, h("span", { class: "muted" }, ` #${e.tradeId}`), e.delta !== null && e.delta !== undefined ? h("span", { class: "num" }, ` ${signed(e.delta, e.percent ?? null)}`) : null),
    h("div", { class: "small" }, e.reasons.join("; ")), e.error ? h("div", { class: "small", style: "color:var(--rx-neg)" }, e.error) : null,
    h("div", { class: "small muted", title: dateTime(at) }, [e.mode === "dry-run" ? "Dry run" : "", ago(at)].filter(Boolean).join(", ")));
}

type Form = Record<string, string | boolean>;
const asForm = (r: Rules): Form => ({ ...Object.fromEntries(NUMBERS.map(([n]) => [n, r[n] === null ? "" : String(r[n])])), blockedUserIds: r.blockedUserIds.join(", "), protectedAssetIds: r.protectedAssetIds.join(", "), whitelist: [...r.whitelistIds, ...r.whitelistNames].join(", "),
  lossMode: r.lossMode, autoDeclineInbound: r.autoDeclineInbound, autoCancelOutbound: r.autoCancelOutbound, skipProjected: r.skipProjected });

/** What is wrong with the words in a field. An ID that isn't one would be dropped without a word, and the item behind it would not be protected. */
const wrong = (name: string, v: string): string | null => NUMBERS.some(([n]) => n === name) ? (v.trim() && !Number.isFinite(Number(v)) ? "Numbers only" : null) : name !== "whitelist" && /[^\d\s,;]/.test(v) ? "IDs only" : null;

export function rulesView(view: View, live: () => boolean): HTMLElement {
  if (!automation.now) return h("p", { role: "alert" }, automation.error || "Your rules are not loaded yet. Open this tab again in a moment.");
  // `shown`: what is saved, as far as this form showed it. What differs in `form` was changed here.
  let last: Rules | null = automation.now.rules;
  const form = asForm(last), shown = { ...form }, put = new Map<string, (v: string | boolean) => void>(), typed = new Map<string, () => string>();
  /** What the boxes show now: the kit tells us a little late what was typed while they still faded in. */
  const read = () => { for (const [name, value] of typed) form[name] = value(); };
  const says = h("span", { class: "small", role: "status" });
  const field = (name: string, label: string, placeholder: string, number = false) => {
    const f = textField({ label, value: String(form[name]), placeholder, onInput: (v) => { f.set({ error: wrong(name, v) }); if (v.trim() === form[name]) return; form[name] = v.trim(); says.textContent = "Not saved yet"; } });
    typed.set(name, () => f.input.value.trim());
    if (number) f.input.inputMode = "decimal";
    put.set(name, (v) => f.set({ value: String(v), error: null }));
    return f.el;
  };
  const flip = (name: keyof Rules, label: string) => {
    const t = checkbox({ label, checked: form[name] === true, onChange: (on) => { form[name] = on; says.textContent = "Not saved yet"; } });
    put.set(name, (v) => t.set({ checked: v === true }));
    return t.el;
  };
  const loss = segments<Rules["lossMode"]>({ label: "Loss limits", value: form.lossMode === "both" ? "both" : "either", choices: [{ value: "either", label: "Either is crossed" }, { value: "both", label: "Both are" }], onChange: (v) => { form.lossMode = v; says.textContent = "Not saved yet"; } });
  put.set("lossMode", (v) => loss.set({ value: v === "both" ? "both" : "either" }));
  /** Another tab saved: show it in every field that wasn't touched here. */
  const sync = () => {
    const now = automation.now?.rules;
    if (!now || now === last) return;
    last = now; read();
    for (const [k, v] of Object.entries(asForm(now))) if (form[k] === shown[k]) { if (form[k] !== v) put.get(k)?.(v); form[k] = shown[k] = v; }
  };
  const save = button({ label: "Save rules", kind: "primary", onPress: async () => {
    read();
    if ([...typed.keys()].some((k) => wrong(k, String(form[k])))) { says.textContent = "Fix the marked fields first."; return; }
    save.set({ busy: true });
    const sent = { ...form }, mine = Object.keys(sent).filter((k) => sent[k] !== shown[k]);
    try { await saveRules(sent, { ...shown }); for (const k of mine) shown[k] = sent[k]!; last = null; sync(); says.textContent = Object.keys(form).some((k) => form[k] !== shown[k]) ? "Not saved yet" : "Saved. Loaded trades are checked again."; } catch { says.textContent = "Couldn't save. Your old rules are still there."; }
    save.set({ busy: false });
  } });
  const log = h("ul", { style: "list-style:none;margin:0;padding:0" }), title = h("h3"), clear = button({ label: "Clear log", kind: "quiet", size: "s", onPress: async () => {
    if (!await confirm({ signal: view.signal, title: "Clear the log?", body: "This erases what the rules said and did. Your rules stay. It can't be undone.", confirm: "Clear", danger: true })) return;
    try { await clearLog(); } catch { says.textContent = "The log couldn't be cleared."; }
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
  const mode = h("div", { style: "display:flex;gap:8px;align-items:center" });
  let wasLive: boolean | null = null;
  const drawMode = () => {
    const on = live();
    if (on === wasLive) return;
    wasLive = on;
    mode.replaceChildren(badge(on ? "Live" : "Dry run", { tone: on ? "warn" : "neutral" }), h("span", { class: "small muted" }, on ? "Nothing happens until you confirm a list." : "Trades are flagged and logged, never declined."));
  };
  const draw = () => { drawMode(); sync(); drawLog(); };
  onTrades(view, draw); draw();
  const group = (name: string, ...kids: Child[]) => h("section", { style: "display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin-top:24px" }, h("h3", null, name), kids);
  return h("div", null,
    mode,
    group("Flag a trade when", h("div", { style: "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:end" }, NUMBERS.map(([n, l]) => field(n, l, "Off", true))),
      h("div", null, h("p", { class: "small muted", style: "margin-bottom:4px" }, "With both loss limits set, flag when"), loss.el),
      field("blockedUserIds", "Always flag these user IDs", "None"), field("protectedAssetIds", "Never give away these item IDs (not for bundles)", "None"), field("whitelist", "Never judge these people (names or IDs)", "None")),
    group("Where", flip("autoDeclineInbound", "Received trades"), flip("autoCancelOutbound", "Sent trades that went bad"), flip("skipProjected", "Leave it alone when I would receive a projected item")),
    h("div", { style: "display:flex;gap:12px;align-items:center;margin-top:24px" }, save.el, says),
    h("section", { style: "margin-top:32px" }, h("div", { style: "display:flex;justify-content:space-between;align-items:center;min-height:32px;margin-bottom:8px" }, title, clear.el), log));
}
