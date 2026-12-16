// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-151.js:2498-2774 (states and wording of the Unpending Robux estimate widget)
// "Pending Robux" section of the Spending panel. Lazy: nothing is requested until the user opens it. Read-only GETs only.
import { h } from "../shared/dom";
import { getTransactionTotals, getTransactionTypes, getTransactions } from "../shared/api";
import { describeEstimate, makeGate, resetEstimate, runEstimate, type Estimate } from "../shared/unpending";

const gate = makeGate();
const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;

export function pendingSection(getUid: () => Promise<number>): HTMLElement {
  const body = h("div", { class: "rx-msg" }, "Open to load.");
  let loaded = false, ctl: AbortController | null = null, uidKey = "";

  async function load() {
    ctl?.abort(); const my = (ctl = new AbortController());
    body.className = "rx-msg"; body.textContent = "Estimating the next 24 hours…";
    let res: Estimate | { status: "failed" };
    try {
      const uid = await getUid(); uidKey = `user:${uid}`;
      res = await runEstimate(uidKey, {
        cancel: my.signal,
        getTypes: () => gate(() => getTransactionTypes(uid)),
        getPage: (type, cursor) => gate(() => getTransactions(uid, type, cursor)),
        getPendingTotal: async () => { const t = await gate(() => getTransactionTotals(uid, "Year")); return typeof t.pendingRobuxTotal === "number" ? t.pendingRobuxTotal : null; },
        onProgress: (m) => { if (ctl === my && !my.signal.aborted) body.textContent = m; },
      });
    } catch { res = { status: "failed" }; }
    if (ctl !== my || my.signal.aborted) return;
    ctl = null; // finished: closing the section now keeps the result
    show(res);
  }

  function show(e: Estimate | { status: "failed" }) {
    body.className = "";
    const retry = () => h("button", { class: "rx-btn rx-ghost", onclick: () => { resetEstimate(uidKey); void load(); } }, "Try again");
    switch (e.status) {
      case "none": body.className = "rx-msg"; body.textContent = "No pending Robux."; return;
      case "insufficient": body.className = "rx-msg"; body.textContent = "Not enough history to estimate the next 24 hours."; return;
      case "too-many": body.className = "rx-msg"; body.textContent = "Too many pending sales to estimate the next 24 hours."; return;
      case "failed": body.replaceChildren(h("div", { class: "rx-msg" }, "The next 24 hours could not be estimated right now. "), retry()); return;
    }
    const d = describeEstimate(e, Date.now());
    const tile = (label: string, val: string) => h("div", { class: "rx-tile" }, h("b", null, val), h("span", null, label));
    body.replaceChildren(
      h("div", { class: "rx-tiles" }, tile("Pending now", d.pending), tile("Pending rows", `${d.count}`),
        tile("Clears in 24 h", e.low === e.high ? R(e.low) : `${R(e.low)} - ${R(e.high)}`)),
      h("div", { class: "rx-note", title: d.notes }, d.headline),
      ...d.lines.map((l) => h("div", { class: "rx-note" }, l)),
      ...(d.notes ? [h("div", { class: "rx-note" }, d.notes)] : []),
      h("div", { class: "rx-bar", style: { marginTop: "6px" } }, h("button", { class: "rx-btn rx-ghost", onclick: () => { resetEstimate(uidKey); void load(); } }, "Refresh")));
  }

  const det = h("details", { ontoggle: () => {
    if (det.open) { if (!loaded) { loaded = true; void load(); } }
    else if (ctl) { ctl.abort(); ctl = null; loaded = false; if (uidKey) resetEstimate(uidKey); }
  } }, h("summary", null, "Pending Robux"), body);
  return det;
}
