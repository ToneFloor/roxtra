// The questions before a decline, a cancel or a block, and the window that shows the run. What is sent, and when it stops: act.ts.
import { h, hides } from "../../../core";
import { alone } from "../../../core/alone";
import { button, type Child } from "../../../ui";
import { progress, rollingNumber } from "../../../ui/flow.shared";
import { checkbox } from "../../../ui/forms.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { read } from "../net";
import { users } from "./api";
import { blockTrader as blockNow, declineAll, roblox, type Agreed, type Run } from "./act";
import type * as Auto from "./automation.shared";
import type { Decision, Direction } from "./automation.shared";
import { drop, myId, signed, type Trade, type View } from "./store.shared";

const count = (n: number) => `${n} trade${n === 1 ? "" : "s"}`;
const LINE = "padding:8px 0;border-top:1px solid var(--rx-line)";
const row = (d: Decision, out: boolean) => h("li", { style: LINE, "data-trade": d.tradeId }, h("b", null, `${out ? "To" : "From"} ${d.userName || `user ${d.userId ?? "?"}`}`), h("span", { class: "muted" }, ` #${d.tradeId}`), d.delta !== null && d.delta !== undefined ? h("div", { class: "num" }, signed(d.delta, d.percent ?? null)) : null,
  h("div", { class: "small" }, d.reasons.join("; ")), d.notes.length ? h("div", { class: "small muted" }, d.notes.join(" ")) : null);

/** A question nobody can read is no question, and showing it would show what streamer mode hides. */
const hidden = (): boolean => {
  if (hides("trades")) { note("Your trades are hidden", "Streamer mode hides your trades, so you couldn't check what you agree to. Turn it off first. Nothing was changed."); return true; }
  return false;
};

/** One question at a time in this tab; the run itself is one at a time for the account, over all tabs (plan decision 20). */
let running = false;
export async function declineFlagged(view: View, flagged: Agreed[], direction: Direction, auto: typeof Auto, gone: (id: number) => void): Promise<void> {
  const me = myId(), out = direction === "outbound", verb = out ? "Cancel" : "Decline", past = out ? "Canceled" : "Declined", n = flagged.length;
  if (running || !me || !n || hidden()) return;
  const list = structuredClone(flagged); // what is shown here is what is done, whatever loads meanwhile
  running = true;
  try {
    if (!await confirm({ signal: view.signal, title: `${verb} ${n === 1 ? "this trade" : `these ${n} trades`}?`, confirm: `${verb} ${n}`, cancel: out ? "Keep" : "Cancel", danger: true,
      body: [h("p", null, "This can't be undone. Each one is read again first; one that changed is left alone."), h("ul", { style: "list-style:none;margin:12px 0 0;padding:0" }, list.map((a) => row(a.decision, out)))] })) return;
    if (view.signal.aborted) return;
    const life = new AbortController(), stop = () => life.abort();
    view.signal.addEventListener("abort", stop, { once: true });
    const bar = progress({ label: `${past} so far`, value: 0 }), done = rollingNumber(0), says = h("p", { role: "status", "aria-live": "polite" }, h("b", { class: "num" }, done.el, ` of ${n}`));
    const end = button({ label: "Stop", onPress: () => { if (life.signal.aborted || finished) win.close(); else { stop(); end.set({ busy: true }); } } });
    let at = 0, finished = false;
    const win = openDialog({ title: out ? "Canceling trades" : "Declining trades", size: "s", closed: true, body: [says, bar.el], actions: [end.el], onClose: stop });
    const r = await alone(`account@${me}`, () => declineAll(list, direction, me, roblox(life, auto.addLog), (s) => {
      done.set({ value: ++at }); bar.set({ value: at / n });
      if (s.what === "done") { gone(s.tradeId); drop(s.tradeId); }
    }));
    finished = true;
    view.signal.removeEventListener("abort", stop);
    bar.set({ value: 1 }); says.textContent = r ? report(r, past) : "Another list of changes is still running. Nothing was sent."; end.set({ label: "Close", busy: false });
  } finally { running = false; }
}
/** What happened, and what didn't. */
export function report(r: Run, past: string): string {
  const why = { "": "", stopped: "You stopped it", account: "Couldn't confirm that you are still logged in to the same account", limited: "Roblox is limiting requests", unknown: "Roblox did not answer the last one, so it may have worked: look at your trades before you try again", log: "The log couldn't be saved" }[r.why];
  return [`${past} ${count(r.done)}.`, r.skipped ? `${count(r.skipped)} left alone because ${r.skipped === 1 ? "it" : "they"} changed or closed.` : "", r.failed ? `${count(r.failed)} without a yes from Roblox (see the log).` : "", why ? `${why}.` : "", r.left ? `${count(r.left)} not touched.` : ""].filter(Boolean).join(" ");
}

const note = (title: string, text: Child) => { const ok = button({ label: "OK", kind: "primary", onPress: () => d.close() }), d = openDialog({ title, size: "s", body: h("p", { role: "status" }, text), actions: [ok.el] }); };
/** Block the person who sent this trade, after a question. The name and id come from Roblox's answer about the trade. */
export async function blockTrader(view: View, t: Trade, decision: Decision | null, auto: typeof Auto | null, gone: (id: number) => void): Promise<void> {
  const me = myId(), seen = t.detail, them = seen?.offers.find((o) => o.user.id !== me)?.user;
  if (running || !me || !seen || !them || hidden()) return;
  running = true;
  try {
    const already = await read(view, "https://apis.roblox.com/user-blocking-api/v1/users/batch-check-reciprocal-block", { fresh: true, retry: false, body: { userIds: [them.id], requesterUserId: me },
      parse: (v) => (v as { users?: { userId?: number; isBlocked?: boolean }[] } | null)?.users?.find((u) => u.userId === them.id)?.isBlocked === true }).catch(() => false);
    const known = them.name || (await users(view, [them.id]).catch(() => [])).find((u) => u.id === them.id)?.name;
    if (view.signal.aborted) return;
    if (!known) return note("Not blocked", "Roblox did not say who this is. Nothing was changed. Try again in a minute.");
    if (already) return note("Already blocked", `@${known} is already blocked. You can unblock them in your Roblox privacy settings.`);
    let also = t.list === "Inbound";
    if (!await confirm({ signal: view.signal, title: `Block @${known}?`, confirm: "Block", danger: true, body: [h("p", null, "They can't send you trades or messages, or join you in games, until you unblock them in your Roblox privacy settings."),
      h("div", { style: "margin-top:12px" }, checkbox({ label: "Decline this trade too", checked: also, onChange: (on) => { also = on; } }).el)] }) || view.signal.aborted) return;
    const d: Decision = decision ?? { tradeId: t.id, userId: them.id, userName: them.displayName || known, decline: true, reasons: [], notes: [], direction: "inbound", giveValue: null, receiveValue: null, delta: null, percent: null, skippedProjected: false, whitelisted: false, waiting: false };
    const r = await blockNow({ seen, decision: d, alsoDecline: also }, me, roblox(view, auto?.addLog));
    if (r.declined === "done") { gone(t.id); drop(t.id); }
    const name = `@${known}`;
    if (r.blocked !== "done") return note("Not blocked", r.blocked === "unknown" ? `Roblox did not answer, so ${name} may be blocked. Look at your Roblox privacy settings before you try again.` : r.blocked === "account" ? "Couldn't confirm that you are still logged in to the same account. Nothing was sent." : r.blocked === "limited" ? "Roblox is limiting requests. Nothing was sent; try again in a minute." : `Roblox refused, so ${name} is not blocked.`);
    note("Blocked", `Blocked ${name}.${{ "": "", done: " The trade is declined.", skipped: " The trade changed or closed, so it was left alone.", failed: " The trade couldn't be declined.", account: " Couldn't confirm your account any more, so the trade was not declined.", unknown: " Roblox did not answer about the trade: it may be declined." }[r.declined]}`);
  } finally { running = false; }
}
