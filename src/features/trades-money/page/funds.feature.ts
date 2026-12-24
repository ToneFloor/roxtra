// The Robux of my communities added up, in Roblox's top bar. The panel with each of them is fundsPanel.ts.
import type { Feature, Start } from "../../../core";
import { robux, short } from "../../../core/format";
import { topBar } from "../../look/public";
import { whoIs } from "../net";
import { fundsOf, kept, sumOf, type Fund } from "./fundsRead";

export const feature: Feature = { on: "bar.groupFunds", pages: "*", when: { near: "#navbar-robux" } };

const PURSE = "M4 8h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 8l10-4 1.5 4M15.5 14h.5";

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me) return;
  const { topBarButton } = await topBar();
  if (ctx.signal.aborted) return;
  let turn = 0, error: unknown = null, now: Promise<Fund[] | null> = Promise.resolve(null);
  const panel = () => import("./fundsPanel");
  const b = topBarButton(ctx, { id: "funds", label: "Community funds", icon: PURSE, load: panel, async open(at) {
    const { openFunds } = await panel();
    if (!ctx.signal.aborted) openFunds(ctx, at, me, now, () => error, () => load(true));
  } });

  async function read(fresh: boolean): Promise<Fund[] | null> {
    const mine = ++turn, ids = ctx.get("bar.groupFundsIds");
    let lost: unknown = null;
    const l = (fresh ? null : kept(me!, ids)) ?? await fundsOf(ctx, me!, ids, (e) => { lost = e; }).catch((e: unknown) => { lost = e; return null; });
    if (ctx.signal.aborted) return l;
    if (mine !== turn) return now;
    error = lost;
    const { total, unread } = sumOf(l ?? []);
    if (!l || unread === l.length) { if (!lost) b.value(null, "robux"); } // nothing read is not 0. A lost answer: what is there stays, it is asked again
    else b.value(`R$ ${short(total)}${unread ? "+" : ""}`, "robux", `${unread ? "at least " : ""}${robux(total)}`, true);
    return l;
  }
  const load = (fresh: boolean) => now = read(fresh);
  const first = () => ctx.again(async () => { await load(false); if (error) throw error; });
  ctx.watch(["bar.groupFundsIds"], () => { b.value(null, "robux"); void first(); });
  ctx.back(60_000, () => void first()); // a sum from the last five minutes still counts: each one costs a request per community
  await first();
};
