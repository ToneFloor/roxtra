// The Robux of my communities, in ROXTRA's group in the top bar. The number is kept in this tab for five minutes, so a page change asks nothing.
// Adapted from RoValra (GPL-3.0) src/content/features/navigation/groupfunds.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Feature, Start } from "../../../core";
import { topBar } from "../../look/public";
import { robux, short } from "../money/format";
import { whoIs } from "../net";
import { fundsOf, kept, sumOf, type Fund } from "./fundsRead";

export const feature: Feature = { on: "bar.groupFunds", pages: "*", when: { near: "#navbar-robux" } };
const COINS = "M5 7.5c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 7.5V12c0 1.7 3.1 3 7 3s7-1.3 7-3V7.5M5 12v4.5c0 1.7 3.1 3 7 3s7-1.3 7-3V12";
const panel = () => import("./fundsPanel");

export const start: Start = async (ctx) => {
  const [me, { topBarButton }] = await Promise.all([whoIs(ctx), topBar()]);
  if (!me || ctx.signal.aborted) return;
  let list: Fund[] | null = null, bad: unknown, turn = 0, late: (() => void) | null = null, reading = Promise.resolve();
  // the panel goes on reading what is pending: the button is not busy for that long
  const b = topBarButton(ctx, { id: "funds", label: "Community funds", icon: COINS, load: panel, open: async (at) => {
    const [{ openFunds }] = await Promise.all([panel(), reading]);
    if (!ctx.signal.aborted) openFunds(ctx, at, me, list, () => bad, async () => { await load(); return list; });
  } });
  const load = () => (reading = read());
  const read = async () => {
    const mine = ++turn, ids = ctx.get("bar.groupFundsIds"), lost = (e: unknown) => { bad = e; return null; }, now = kept(me, ids) ?? await fundsOf(ctx, me, ids, lost).catch(lost);
    if (mine !== turn || ctx.signal.aborted) return;
    list = now;
    const { total, unread } = sumOf(now ?? []);
    if (!now || now.some((g) => g.robux === undefined)) late ??= ctx.after(30_000, () => void load()); // once more by itself
    if (!now?.length || unread === now.length) b.value(null, "robux");
    else b.value(`R$ ${short(total)}${unread ? "+" : ""}`, "robux", `${unread ? "at least " : ""}${robux(total)}`, true);
  };
  ctx.watch(["bar.groupFundsIds"], () => void load());
  await load();
};
