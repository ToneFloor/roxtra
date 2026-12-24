// The questions before a decline, a cancel or a block, and the window that shows the run. What is sent, and when it stops: act.ts.
import { h, hides, watchSettings } from "../../../core";
import { alone } from "../../../core/alone";
import { button } from "../../../ui";
import { progress, rollingNumber } from "../../../ui/flow.shared";
import { checkbox } from "../../../ui/forms.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { read } from "../net";
import { users } from "./api";
import { blockTrader as blockNow, declineAll, roblox, type Agreed, type Run } from "./act";
import type * as Auto from "./automation.shared";
import type { Decision, Direction } from "./automation.shared";
import type { TradeDetail } from "../money/sum";
import { drop, judgedOn, many, myId, pageLife, prices, sidesOf, signed, valuesFrom, type Trade, type View } from "./store.shared";

const LINE = "padding:8px 0;border-top:1px solid var(--rx-line)";
/** A decision knows no bundles, so the trade itself names them. */
const bundles = (seen: TradeDetail) => { const s = sidesOf(seen, myId()); return ([["You give", s?.mine], ["You get", s?.theirs]] as const).map(([name, o]) => !!o?.bundles.length && h("div", { class: "small" }, `${name} the ${o.bundles.length > 1 ? "bundles" : "bundle"} `,
  o.bundles.map((b, i) => [i ? ", " : "", h("a", { href: `/bundles/${b.id}/`, target: "_blank", rel: "noopener", style: "color:var(--rx-link)" }, b.name || `#${b.id}`)]))); };
const row = ({ decision: d, seen }: Agreed, out: boolean) => h("li", { style: LINE, "data-trade": d.tradeId }, h("b", null, `${out ? "To" : "From"} ${d.userName || `user ${d.userId ?? "?"}`}`), h("span", { class: "muted" }, ` #${d.tradeId}`), d.delta !== null && d.delta !== undefined ? h("div", { class: "num" }, signed(d.delta, d.percent ?? null)) : null,
  h("div", { class: "small" }, d.reasons.join("; ")), d.notes.length ? h("div", { class: "small muted" }, d.notes.join(" ")) : null, bundles(seen));

/** By what the results in the question were counted, as in the question before sending. Empty when no rule about value had a say. */
const judged = (view: View, list: Agreed[]): string => {
  const told = list.filter(({ decision: d }) => typeof d.delta === "number"), basis = prices(view).basis ?? "rap";
  return told.length ? `${judgedOn(basis, view.get("trades.robuxAfterTax") && told.some(({ seen }) => sidesOf(seen, myId())?.theirs.robux))}${basis === "value" ? ` ${valuesFrom()}` : ""}` : "";
};

/** A question nobody can read is no question, and showing it would show what streamer mode hides. */
const hidden = (page: AbortSignal): boolean => {
  if (hides("trades")) { note(page, "Your trades are hidden", "Streamer mode hides your trades, so you couldn't check what you agree to. Turn it off first. Nothing was changed."); return true; }
  return false;
};

/** Another tab can switch it off while the button, the question or the run still stands. */
const live = (view: View): boolean => view.get("trades.rules") && view.get("trades.live"), OFF = "\"Decline or cancel flagged trades\" was switched off";

/** One question at a time in this tab; the run itself is one at a time for the account, over all tabs (plan decision 20). */
let running = false;
const busy = (): void => void toast({ text: "Still busy with the last one" });
export async function declineFlagged(view: View, flagged: Agreed[], direction: Direction, auto: typeof Auto, gone: (id: number) => void): Promise<void> {
  const me = myId(), page = pageLife(), out = direction === "outbound", verb = out ? "Cancel" : "Decline", past = out ? "Canceled" : "Declined", n = flagged.length;
  const off = () => { if (live(view)) return false; note(page, "Nothing was sent", `${OFF}.`); return true; };
  if (running) return busy();
  if (!me || !n || hidden(page) || off()) return;
  const list = structuredClone(flagged), counted = judged(view, list); // what is shown here is what is done, whatever loads meanwhile
  running = true;
  try {
    if (!await confirm({ signal: view.signal, title: `${verb} ${n === 1 ? "this trade" : `these ${n} trades`}?`, confirm: `${verb} ${n}`, cancel: out ? "Keep" : "Cancel", danger: true,
      body: [h("p", null, "This can't be undone. Each one is read again first; one that changed is left alone."), counted && h("p", { class: "small muted" }, counted), h("ul", { style: "list-style:none;margin:12px 0 0;padding:0" }, list.map((a) => row(a, out)))] })) return;
    if (view.signal.aborted || off()) return;
    const life = new AbortController(), stop = () => life.abort();
    let stopped = "You stopped it";
    view.signal.addEventListener("abort", stop, { once: true });
    const unwatch = watchSettings(() => { if (!live(view)) { stopped = OFF; stop(); } });
    const bar = progress({ label: `${past} so far`, value: 0 }), done = rollingNumber(0), says = h("p", { role: "status", "aria-live": "polite" }, h("b", { class: "num" }, done.el, ` of ${n}`));
    const end = button({ label: "Stop", onPress: () => { if (life.signal.aborted || finished) win.close(); else { stop(); end.set({ label: "Stopping…", busy: true }); } } });
    let at = 0, finished = false, shut = false;
    const win = openDialog({ title: out ? "Canceling trades" : "Declining trades", size: "s", closed: true, signal: page, body: [says, bar.el], actions: [end.el], onClose: () => { shut = true; stop(); } });
    const r = await alone(`account@${me}`, () => declineAll(list, direction, me, roblox(life, auto.addLog), (s) => {
      done.set({ value: ++at }); bar.set({ value: at / n });
      if (s.what === "done" || s.what === "closed") { gone(s.tradeId); drop(s.tradeId); }
    }));
    finished = true;
    view.signal.removeEventListener("abort", stop); unwatch();
    const text = r ? report(r, past, stopped) : "Another list of changes is still running. Nothing was sent.";
    bar.set({ value: 1 }); says.textContent = text; end.set({ label: "Close", busy: false });
    if (shut) toast({ text, ms: 0 }); // the window is gone, what was done must still be said
  } finally { running = false; }
}
/** What happened, and what didn't. */
export function report(r: Run, past: string, stopped: string): string {
  const unknown = "Roblox did not answer the last one, so it may have worked: look at your trades before you try again", log = "The log couldn't be saved";
  const why = { "": "", stopped, account: "Couldn't confirm that you are still logged in to the same account", limited: "Roblox is limiting requests", unknown, log, "unknown, log": `${unknown}. ${log}` }[r.why];
  return [`${past} ${many(r.done, "trade")}.`, r.skipped ? `${many(r.skipped, "trade")} left alone because ${r.skipped === 1 ? "it" : "they"} changed or closed.` : "", r.unread ? `${many(r.unread, "trade")} couldn't be read again, so ${r.unread === 1 ? "it was" : "they were"} left alone.` : "", r.failed ? `${many(r.failed, "trade")} without a yes from Roblox (see the log).` : "", why ? `${why}.` : "", r.left ? `${many(r.left, "trade")} not touched.` : ""].filter(Boolean).join(" ");
}

/** Closing our panel doesn't take it away: it says what became of a block. On another page it is a message, no window. */
const note = (page: AbortSignal, title: string, text: string) => { if (page.aborted) return void toast({ text, ms: 0 }); const ok = button({ label: "OK", kind: "primary", onPress: () => d.close() }), d = openDialog({ title, size: "s", signal: page, body: h("p", { role: "status" }, text), actions: [ok.el] }); };
/** Block the person who sent this trade, after a question. The name and id come from Roblox's answer about the trade. */
export async function blockTrader(view: View, t: Trade, decision: Decision | null, auto: typeof Auto | null, gone: (id: number) => void): Promise<void> {
  const me = myId(), page = pageLife(), seen = t.detail, them = seen?.offers.find((o) => o.user.id !== me)?.user;
  if (running) return busy();
  if (!me || !seen || !them || hidden(page)) return;
  running = true;
  try {
    const already = await read(view, "https://apis.roblox.com/user-blocking-api/v1/users/batch-check-reciprocal-block", { fresh: true, retry: false, body: { userIds: [them.id], requesterUserId: me },
      parse: (v) => (v as { users?: { userId?: number; isBlocked?: boolean }[] } | null)?.users?.find((u) => u.userId === them.id)?.isBlocked === true }).catch(() => false);
    const known = them.name || (await users(view, [them.id]).catch(() => [])).find((u) => u.id === them.id)?.name;
    if (view.signal.aborted) return;
    if (!known) return note(page, "Not blocked", "Roblox did not say who this is. Nothing was changed. Try again in a minute.");
    if (already) return note(page, "Already blocked", `@${known} is already blocked. You can unblock them in your Roblox privacy settings.`);
    let also = t.list === "Inbound";
    if (!await confirm({ signal: view.signal, title: `Block @${known}?`, confirm: "Block", danger: true, body: [h("p", null, "They can't send you trades or messages, or join you in games, until you unblock them in your Roblox privacy settings."),
      h("div", { style: "margin-top:12px" }, checkbox({ label: "Also decline this trade", checked: also, onChange: (on) => { also = on; } }).el)] }) || view.signal.aborted) return;
    const d: Decision = decision ?? { tradeId: t.id, userId: them.id, userName: them.displayName || known, decline: true, reasons: [], notes: [], direction: "inbound", giveValue: null, receiveValue: null, delta: null, percent: null, skippedProjected: false, whitelisted: false, waiting: false };
    const r = await blockNow({ seen, decision: d, alsoDecline: also }, me, roblox(view, auto?.addLog));
    if (r.declined === "done" || r.declined === "closed") { gone(t.id); drop(t.id); }
    const name = `@${known}`;
    if (r.blocked !== "done") return note(page, r.blocked === "unknown" ? "No clear answer" : "Not blocked", r.blocked === "unknown" ? `Roblox did not answer, so ${name} may be blocked. Look at your Roblox privacy settings before you try again.` : r.blocked === "account" ? "Couldn't confirm that you are still logged in to the same account. Nothing was sent." : r.blocked === "limited" ? "Roblox is limiting requests. Nothing was sent; try again in a minute." : r.blocked === "stopped" ? "Stopped. Nothing was sent." : `Roblox refused, so ${name} is not blocked.`);
    note(page, "Blocked", `Blocked ${name}.${{ "": "", done: " The trade is declined.", closed: " The trade was closed already.", changed: " The trade changed, so it was left alone.", unread: " The trade couldn't be read again, so it was left alone.", failed: " The trade couldn't be declined.", account: " Couldn't confirm your account any more, so the trade was not declined.", unknown: " Roblox did not answer about the trade: it may be declined.", stopped: " It was stopped before the trade was declined." }[r.declined]}`);
  } finally { running = false; }
}
