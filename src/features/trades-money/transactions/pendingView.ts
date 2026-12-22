// "Pending" in the Spending window: how much of my pending Robux clears in the next 24 hours. Closing it stops the reading.
// States and wording follow RoGold 2.1.2 (Alrovi ApS), used with the owner's permission; not covered by ROXTRA's GPL grant. See pending.ts.
import { h } from "../../../core";
import { button, mask } from "../../../ui";
import { disclosure, emptyState, progress, swap } from "../../../ui/flow.shared";
import type { Life } from "../net";
import { records, totals, typesUsed } from "./api";
import { describeEstimate, makeGate, resetEstimate, runEstimate } from "./pending";

const gate = makeGate();
export function pendingView(view: Life, uid: number): HTMLElement {
  const box = h("div"), key = `user:${uid}`;
  const again = (label: string) => button({ label, size: "s", onPress: () => { resetEstimate(key); void load(); } }).el;
  let ready = false;
  async function load(): Promise<void> {
    ready = false;
    const says = h("p", { role: "status", class: "muted" }, "Reading your pending sales. This can take a minute.");
    void swap(box, h("div", { class: "stack" }, says, h("div", { style: "width:100%" }, progress({ label: "Estimating", value: null }).el)));
    const e = await runEstimate(key, { cancel: view.signal, getTypes: () => gate(() => typesUsed(view, uid, false)),
      getPage: (type, cursor) => gate(async () => { const p = await records(view, uid, type, cursor, false); return { data: p.data, nextPageCursor: p.next }; }),
      getPendingTotal: async () => (await gate(() => totals(view, uid, "Year", false)))["pendingRobuxTotal"] ?? null, onProgress: (m) => { says.textContent = m; } }).catch(() => ({ status: "failed" }) as const);
    if (view.signal.aborted) return;
    ready = e.status !== "failed";
    if (e.status === "none") return void swap(box, emptyState({ title: "No pending Robux", text: "Everything you earned has arrived." }));
    if (e.status === "insufficient" || e.status === "too-many") return void swap(box, emptyState({ title: "No estimate this time", text: e.status === "insufficient" ? "There is not enough history to tell what clears in the next 24 hours." : "There are too many pending sales to tell what clears in the next 24 hours." }));
    if (e.status === "failed" || !("low" in e)) return void swap(box, h("div", { class: "stack" }, h("p", { role: "alert" }, "The estimate did not work this time."), again("Try again")));
    const d = describeEstimate(e, Date.now());
    void swap(box, h("div", { class: "stack" }, mask(h("h2", null, d.headline), "robux"), mask(h("div", null, d.lines.map((l) => h("p", null, l))), "robux"), mask(h("p", { class: "muted" }, `${d.pending} pending now, in ${d.count.toLocaleString("en-US")} transactions.`), "robux"),
      h("div", { style: "width:100%" }, disclosure({ label: "How this is worked out", body: h("p", { class: "muted" }, `It compares how long your earlier sales stayed pending with the ones that are pending now. It is a guess, not Roblox's number. ${d.notes}`) }).el), again("Work it out again")));
  }
  // a finished estimate is kept for when the window opens again; a half one starts over
  view.signal.addEventListener("abort", () => { if (!ready) resetEstimate(key); }, { once: true });
  void load();
  return box;
}
