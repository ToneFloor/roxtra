// The "Pending" tab of the Spending window: how much of the pending Robux probably arrives within a day, and when the next come. It only reads.
import { h } from "../../../core";
import { many } from "../../../core/format";
import { button, mask } from "../../../ui";
import { disclosure, emptyState, failed, progress, swap, waitText } from "../../../ui/flow.shared";
import type { Life } from "../net";
import { records, totals, typesUsed } from "./api";
import { describeEstimate, makeGate, resetEstimate, runEstimate, type Ready } from "./pending";

/** One line for the whole page, also after the window was closed and opened again. */
const line = makeGate();
const EMPTY = {
  none: { title: "Nothing is pending right now", text: "The Robux from your sales and payouts are all in your account." },
  insufficient: { title: "Not enough history yet", text: "An estimate needs earlier sales that have already arrived, to compare with the pending ones." },
  "too-many": { title: "No estimate right now", text: "Not everything that is pending could be read, and a guess without it could be far off." },
};

function result(r: Ready, again: HTMLElement): HTMLElement {
  const d = describeEstimate(r, Date.now());
  const count = d.count ? ` in ${r.partial ? "at least " : ""}${many(d.count, "transaction")}` : ""; // a cut history: the sum covers more than the rows that were read
  const why = disclosure({ label: "How this is estimated", body: [h("p", null, "Your earlier sales are compared with the ones that are pending now. This is a guess, not Roblox's number."), d.notes ? h("p", { style: "margin-top:8px" }, d.notes) : null] }).el;
  why.style.justifySelf = "stretch";
  return h("div", { class: "stack" }, mask(h("h2", null, d.headline), "amounts"), d.lines.map((t) => mask(h("p", null, t), "amounts")),
    mask(h("p", { class: "muted" }, "Pending in all: ", h("b", { class: "num" }, d.pending), count), "amounts"), why, again);
}

/** `view` is the life of the window, not of the tab. */
export function pendingView(view: Life, uid: number): HTMLElement {
  const box = h("div", { style: "margin-top:16px" }), key = String(uid);
  let fails = 0;
  const ask = <T>(go: () => Promise<T>) => line(async () => { view.signal.throwIfAborted(); return go(); });
  const again = () => { resetEstimate(key); void go(); };
  const go = async () => {
    const says = h("p", { role: "status" }), bar = progress({ label: "Looking up pending sales", value: null }).el; // runEstimate fills in the words at once
    const run = runEstimate(key, {
      getTypes: () => ask(() => typesUsed(view, uid, false)),
      getPage: (type, cursor) => ask(async () => { const p = await records(view, uid, type, cursor, false); return { data: p.data, nextPageCursor: p.next }; }),
      getPendingTotal: () => ask(async () => (await totals(view, uid, "Year", false))["pendingRobuxTotal"] ?? null),
      onProgress: (text) => { if (!view.signal.aborted && says.textContent !== text) says.textContent = text; },
      cancel: view.signal,
    });
    const kept = await Promise.race([run, null]); // a kept estimate stands there at once, without the bar first
    if (view.signal.aborted) return;
    if (!kept) { bar.style.justifySelf = "stretch"; void swap(box, h("div", { class: "stack" }, says, bar)); }
    const r = kept ?? await run;
    if (view.signal.aborted) return;
    if (r.status === "failed") {
      const what = "Couldn't load your pending Robux.", stop = ++fails > 3; // one run can outlast the time in which failed() counts its own tries
      const el = failed(stop ? what + waitText(r.error) : what, stop ? null : r.error, again); // null: it stops asking by itself
      el.addEventListener("click", () => { fails = 0; }, true); // a press starts the count again
      void swap(box, el); return;
    }
    fails = 0;
    const more = button({ label: "Read again", size: "s", onPress: again }).el;
    void swap(box, r.status === "ready" ? result(r, more) : emptyState({ ...EMPTY[r.status], action: more }));
  };
  void go();
  return box;
}
