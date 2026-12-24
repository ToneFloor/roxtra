// "Total I spent in this game": a button in the Store tab. Nothing is read before it is pressed.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { read, viewer } from "../../core/net";
import { button, enter, mask } from "../../ui";
import { failed, rollingNumber, swap } from "../../ui/flow.shared";
import { gameOf, type Game } from "./game.shared";
import { page } from "./logic/read";
import { coverage, spentScan } from "./logic/spent";
import { storeBox } from "./storebox.shared";
import { date, many, robux } from "../../core/format";

export const feature: Feature = { on: "store.spent", pages: ["game"], when: { near: "#store, #rx-store-tools" } };

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx), uid = viewer(), b = uid === null ? null : await storeBox(ctx);
  if (!game || uid === null || !b) return;
  let part: HTMLElement | null = null;
  const open = button({ label: "Total I spent in this game", kind: "quiet", size: "s", onPress: () => { open.set({ disabled: true }); b.below.append(part = spending(ctx, game, uid)); void enter(part); } });
  b.tools.append(open.el); b.fit();
  ctx.undo(() => { open.el.remove(); part?.remove(); b.fit(); });
};

function spending(ctx: Ctx, game: Game, uid: number): HTMLElement {
  const total = rollingNumber(0, robux), sum = h("p", { class: "sum", hidden: true }, total.el), note = mask(h("p", { class: "muted", role: "status" }), "amounts"), top = h("div"), box = mask(h("div", null, sum, top), "amounts");
  const url = `https://apis.roblox.com/transaction-records/v1/users/${uid}/transactions?transactionType=Purchase&limit=100&sortOrder=Desc`; // without Desc the oldest come first
  let fresh = false;
  const scan = spentScan({
    ctx: { universeId: game.universeId, placeIds: [game.placeId, game.rootPlaceId] }, account: uid, viewer, changed: () => draw(),
    page: (cursor) => read(ctx, cursor ? `${url}&cursor=${encodeURIComponent(cursor)}` : url, { private: true, maxAge: 300_000, retry: false, fresh, parse: (r) => page(r) }),
  });
  const go = button({ label: "Read older purchases", size: "s", onPress: () => void (scan.state === "done" || scan.state === "capped" ? (fresh = true, scan.again()) : scan.more()) }), more = h("div", { class: "more" }, go.el);
  function draw(): void {
    const s = scan.state, t = scan.totals(), reading = s === "reading";
    if (s === "failed") more.replaceChildren(failed(`Couldn't read ${t.scanned ? "older" : "your"} purchases.`, scan.error, () => void scan.more())); else if (!more.contains(go.el)) more.replaceChildren(go.el);
    go.el.hidden = s === "idle";
    if (s === "idle") { sum.hidden = true; top.replaceChildren(); note.textContent = "The logged-in account changed. Reload the page to see its total."; return; }
    note.textContent = reading ? `Reading your purchase history… ${many(t.scanned, "purchase")} so far` : s === "failed" && !t.scanned ? "" : `${t.count ? `${many(t.count, "purchase")} in this game${t.pending ? ` (${t.pending} still pending)` : ""}. ` : "No purchases in this game found. "}${coverage(s, t, date)}`;
    sum.hidden = !t.count && s !== "done"; // R$ 0 only when the whole history was read
    total.set({ value: t.total });
    go.set({ busy: reading, label: s === "done" || s === "capped" ? "Read again" : "Read older purchases" });
    if (!reading) void swap(top, h("ul", { class: "items" }, t.byItem.slice(0, 8).map((x) => h("li", null, h("span", null, `${x.name}${x.count > 1 ? ` ×${x.count}` : ""}`), h("b", { class: "num" }, robux(x.total))))));
  }
  void scan.more();
  return h("section", { class: "part", "aria-label": "Total I spent in this game" }, h("h3", null, "Total I spent in this game"), box, note, more);
}
