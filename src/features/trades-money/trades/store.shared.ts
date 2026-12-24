// The trades of this page: one list, one set of details, names, values and verdicts, for Roblox's own view and for Trade insights. They
// can't disagree because both ask here. Nothing in here changes anything on Roblox.
import type { Ctx } from "../../../core";
import { AGAIN, again as askAgain, back } from "../../../core/again";
import { robux } from "../../../core/format";
import { creditParts, itemWorth, type Basis, type RolimonsItem } from "../rolimons/table";
import { rolimonsValues } from "../rolimons/client";
import { ROLIMONS_TTL_MS } from "../rolimons/policy";
import { sidesOf, summarize, type ItemInfo, type Outcome, type PriceOpts, type Side, type Summary, type TradeAsset, type TradeBundle, type TradeDetail, type TradeOffer, type TradeUser } from "../money/sum";
import { ApiError, isAbort, sorry, statusOf, whoIs } from "../net";
import type { Life } from "../net";
import { trade, tradePage, users, type TradeRow } from "./api";
import { namelessUsers, type TradeList } from "./reading";

// Loaded once with the store, for every part of the trades page.
export { creditParts, itemLink, SITE } from "../rolimons/table";
export { arrow, barSplit, chipLabel, gapsOf, gapWords, itemInfo, itemTitle, known, sidesOf, VERDICT, type ItemInfo, type Outcome, type Side, type TradeAsset, type TradeBundle, type TradeDetail, type TradeOffer, type TradeUser } from "../money/sum";
export { brief, signed } from "../money/format";
export { many, number } from "../../../core/format";
export { robux };
export type { TradeList } from "./reading";
export { isAbort, sorry };
/** What a result is counted by: the same words everywhere. */
export const countedBy = (basis: Basis): string => (basis === "value" ? "Rolimons Value, or RAP where there is none" : "RAP");
/** Under a result somebody is about to act on. `fee`: Robux come in, and count without the fee. */
export const judgedOn = (basis: Basis, fee: boolean): string => `Judged on ${countedBy(basis)}${fee ? ", Robux after Roblox's 30% fee" : ""}.`;
/** Whose the values are, and how old. */
export const valuesFrom = (): string => `${creditParts(Date.now(), values.at, values.stale).join("")}.`;
/** How long to wait before the next try, in ms; 0 when Roblox doesn't say. */
export const waitAfter = (e: unknown): number => (e instanceof ApiError ? (e.retryAfter ?? 0) * 1000 : 0);

/** The result card under Roblox's opened trade: native.feature.ts works it out, card.feature.ts draws it. */
export type ResultItem = { side: "give" | "get"; id: number; info: ItemInfo; name: string; serial: number | null; /** Then `id` is the bundle's. */ bundle?: true };
/** `open`: received or sent, so it can still be accepted or cancelled. */
export type Result = { open: boolean; out: Outcome; sums: { give: Side; get: Side }; items: ResultItem[] };
export const result: { now: Result | null; draw: ((host: HTMLElement) => void) | null } = { now: null, draw: null };

/** detail: read on this page. shown: that, or the short copy this tab kept, which is good enough to look at and never to act on. */
export type Trade = TradeRow & { list: TradeList; detail: TradeDetail | null; shown: TradeDetail | null; failed: boolean; /** The last read's error. */ why?: unknown };
export type Listing = { rows: Trade[]; cursor: string | null; started: boolean; busy: boolean; /** Busy with its first page by itself, behind what is shown. */ quiet?: boolean; error: string; why?: unknown; /** Roblox gave the same page twice. */ looped: boolean; /** When its first page last came. */ got?: number };
/** off: the setting. failed: Rolimons can't be reached and nothing is saved. */
export type ValueState = "off" | "waiting" | "ok" | "failed";

const lists = new Map<TradeList, Listing>(), byId = new Map<number, Trade>(), names = new Map<number, TradeUser>(), heard = new Set<(only: Only) => void>();
const loading = new Map<number, Promise<void>>();
export const values = { items: new Map<number, RolimonsItem>(), at: 0, stale: false, state: "waiting" as ValueState };
const known = new Set<number>(), wanted = new Set<number>();
let me: number | null = null, asked: Promise<number | null> | null = null, askAt = 0, fails = 0, pricing: Promise<void> | null = null, told = false;

/** A feature, or a window of ours that can close before the page does. */
export type View = Pick<Ctx, "get" | "signal">;
/** The trades that changed. null: any of them can have. */
export type Only = ReadonlySet<number> | null;
let which: Set<number> | null = new Set();
/** `run` when anything here changed, at most once per frame. */
export function onTrades(ctx: View, run: (only: Only) => void): void { heard.add(run); ctx.signal.addEventListener("abort", () => heard.delete(run), { once: true }); }
/** `ids`: it changed nothing in any other trade, so a long list need not be drawn anew for one answer. */
export function changed(ids?: Iterable<number>): void {
  if (!ids) which = null; else for (const id of ids) which?.add(id);
  if (told) return;
  told = true;
  requestAnimationFrame(() => { const only = which; told = false; which = new Set(); for (const run of [...heard]) run(only); });
}
export const myId = (): number | null => me;
export const who = (ctx: Life): Promise<number | null> => asked ??= whoIs(ctx).then((id) => { me = id; if (id) recall(id); else asked = null; return id; }, (e: unknown) => { asked = null; throw e; });

const visitors = new Set<AbortSignal>();
let stay = new AbortController(); // ends with the visit, not with the window that asked
export const pageLife = (): AbortSignal => stay.signal;
/** The lists last one visit to the page: when the last of its features stops they are forgotten, so the next visit sees new trades. */
export function visit({ signal }: Life): void {
  if (signal.aborted || visitors.has(signal)) return;
  // the visit's, not a window's: closed and opened again, Trade insights has the trades of now
  if (!visitors.size) back(() => { for (const [list, l] of lists) if (l.started) void more(stay, list, true, true); return true; }, stay.signal);
  visitors.add(signal);
  signal.addEventListener("abort", () => { visitors.delete(signal); if (!visitors.size) { lists.clear(); cursors.clear(); stay.abort(); stay = new AbortController(); } }, { once: true });
}
export function listing(list: TradeList): Listing {
  let l = lists.get(list);
  if (!l) lists.set(list, l = { rows: [], cursor: null, started: false, busy: false, error: "", looped: false });
  return l;
}
export const tradeOf = (id: number): Trade | null => byId.get(id) ?? null;
const cursors = new Map<TradeList, Set<string>>(), dropped = new Set<number>();
/** The next page of a list, names included. Never two at a time. `again`: its first page as it is now; the old rows stay until that is here, those behind it for good.
 *  `quiet`: nobody asked for it, so a lost answer changes nothing: the next return asks again. */
export async function more(ctx: Life, list: TradeList, again = false, quiet = false): Promise<void> {
  const l = listing(list), cursor = again ? null : l.cursor;
  if (l.busy || (l.started && !cursor && !again)) return;
  if (!quiet) { visit(ctx); l.error = ""; }
  l.busy = true; l.quiet = quiet; changed();
  try {
    await who(ctx);
    const p = await tradePage(ctx, list, cursor ?? "", !cursor); // the first page is asked once a visit: an answer kept from the last one may lack a trade
    await nameAll(ctx, p.rows);
    const was = again ? l.rows.splice(0) : [], both = was.map((x) => p.rows.some((r) => r.id === x.id)).lastIndexOf(true);
    // An old row above the last one that both have, and not in the new page, has gone; those below it stay. None in both: nobody read what is in between, so the list starts anew
    const rest = p.next && both >= 0 ? was.slice(both + 1) : [];
    if (!rest.length) { // else it goes on where the old list ended
      const seen = (cursor && cursors.get(list)) || new Set<string>();
      if (cursor) seen.add(cursor);
      cursors.set(list, seen);
      l.looped = !!p.next && seen.has(p.next);
      l.cursor = l.looped ? null : p.next;
    }
    l.started = true;
    if (!cursor) l.got = Date.now();
    if (!l.cursor) l.error = ""; // a next page that failed is still missing; without one nothing is
    for (const r of p.rows) {
      if (l.rows.some((x) => x.id === r.id) || (dropped.has(r.id) && (list === "Inbound" || list === "Outbound"))) continue; // a page asked for before it was dropped still has it
      const same = was.find((x) => x.id === r.id);
      if (same) { l.rows.push(Object.assign(same, r)); continue; }
      const old = byId.get(r.id), t: Trade = { ...r, list, detail: old?.detail ?? null, shown: old?.shown ?? short.get(r.id) ?? null, failed: false };
      byId.set(r.id, t); l.rows.push(t);
    }
    l.rows.push(...rest);
  } catch (e) { if (!isAbort(e) && !quiet) { l.error = sorry(e, "trades"); l.why = e; } } finally { l.busy = l.quiet = false; changed(); }
}
const unnamed = new Set<number>();
let naming: AbortController | null = null; // the visit whose names are being asked for
/** The rules know people by name too, and Roblox's answer about a trade can lack it. */
const nameOffers = (d: TradeDetail) => { for (const o of d.offers) { const u = names.get(o.user.id); if (u) o.user = { ...o.user, name: o.user.name || u.name, displayName: o.user.displayName || u.displayName || u.name }; } };
const nameIt = (r: TradeRow) => { const u = names.get(r.user.id), name = u?.name || r.user.name || `User ${r.user.id}`; r.user = { ...r.user, name, displayName: u ? u.displayName || name : r.user.displayName || name }; };
async function askNames(): Promise<void> {
  const need = [...unnamed];
  for (let i = 0; i < need.length; i += 100) for (const u of await users(stay, need.slice(i, i + 100))) { names.set(u.id, u); unnamed.delete(u.id); }
  for (const l of lists.values()) l.rows.forEach(nameIt);
  for (const t of byId.values()) if (t.detail) nameOffers(t.detail);
  changed();
  if (need.some((i) => unnamed.has(i))) throw new Error("Roblox left out some names"); // asked for again like a lost answer
}
/** The list waits for one try. A lost answer is asked for again behind it. */
async function nameAll(ctx: Life, rows: TradeRow[]): Promise<void> {
  for (const id of namelessUsers(rows)) if (!names.has(id)) unnamed.add(id);
  if (naming === stay) await askNames().catch(() => undefined);
  else if (unnamed.size) await new Promise<void>((tried) => { const mine = naming = stay; void askAgain(mine, "trades.names", () => askNames().finally(tried)).then(() => { if (naming === mine) naming = null; }); });
  ctx.signal.throwIfAborted();
  rows.forEach(nameIt);
}
/** It is gone: declined, cancelled or closed. */
export function drop(tradeId: number): void {
  dropped.add(tradeId);
  for (const l of lists.values()) l.rows = l.rows.filter((r) => r.id !== tradeId);
  byId.delete(tradeId); changed();
}

/** Reads one trade once. A trade that can't be read is marked and can be asked for again. */
export function detail(ctx: View, t: Trade): Promise<void> {
  if (t.detail) return Promise.resolve();
  let p = loading.get(t.id);
  if (!p) loading.set(t.id, p = (async () => {
    try {
      const d = await trade({ signal: stay.signal }, t.id); // the visit's: the chips and Trade insights share this read, and closing one must not end it for the other
      if (!sidesOf(d, me)) throw new Error("Not my trade");
      nameOffers(d);
      t.detail = t.shown = d; t.failed = false;
      remember(d);
      await price(ctx, d.offers.flatMap((o) => o.userAssets.map((a) => a.assetId)));
    } catch (e) { if (!isAbort(e)) { t.failed = !t.shown; t.why = e; } if (statusOf(e) === 429) throw e; } finally { loading.delete(t.id); changed([t.id]); }
  })());
  return p;
}

/** Gets Rolimons' values for these items. Everything asked in the same moment goes out as one message. Ids are done only once an answer
 *  came; after a failure everybody is told (onTrades) when they can be asked for again: after 15 s, a minute, then every ten, never for a hidden page. */
export function price(ctx: View, ids: Iterable<number>): Promise<void> {
  const state = !ctx.get("trades.rolimons") ? "off" : values.state !== "off" ? values.state : values.at ? "ok" : Date.now() < askAt ? "failed" : "waiting"; // switched on again: what we have still counts
  if (state !== values.state) { values.state = state; changed(); } // what is drawn already says it too
  if (state === "off") return Promise.resolve();
  renew(ctx);
  if (!pricing && Date.now() < askAt) return Promise.resolve();
  return ask([...ids].filter((id) => Number.isSafeInteger(id) && id > 0 && !known.has(id))); // no answer to a question without an id would pass for an outage
}
let armed: AbortSignal | null = null; // the visit that waits for the user to come back
/** Values grow old on an open page: when the user is back, all are asked for again in one message. A question about one of them goes first and waits for the worker's newer
 *  table: without it the old one is the answer. What we have stands until then. */
function renew(ctx: View): void {
  if (armed && !armed.aborted) return;
  armed = stay.signal; // not the life of who asked: Trade insights can close before the user is back
  back(() => { armed = null; void price(ctx, []); }, armed);
  if (Date.now() - values.at > ROLIMONS_TTL_MS) void rolimonsValues([...known].slice(0, 1), true).then((r) => { if (r) void ask(known); });
}
function ask(ids: Iterable<number>): Promise<void> {
  for (const id of ids) wanted.add(id);
  if (!wanted.size) return Promise.resolve();
  return pricing ??= (async () => {
    await new Promise((r) => setTimeout(r, 40));
    while (wanted.size) {
      const need = new Set(wanted), r = await rolimonsValues(need);
      if (!r) {
        const ms = AGAIN[fails++] ?? 600_000;
        askAt = Date.now() + ms; wanted.clear(); if (values.state === "waiting") values.state = "failed";
        setTimeout(() => { if (document.hidden) document.addEventListener("visibilitychange", () => changed(), { once: true }); else changed(); }, ms + 50);
        return changed();
      }
      fails = 0;
      // a newer table: prices of two moments must not stand in one trade, so those we have are asked for again with these
      if (r.at !== values.at && [...known].some((id) => !need.has(id))) { for (const id of known) wanted.add(id); continue; }
      const first = values.state !== "ok"; // until now nothing could be judged by them
      for (const id of need) { known.add(id); wanted.delete(id); values.items.delete(id); }
      for (const [id, it] of r.items) values.items.set(id, it);
      Object.assign(values, { at: r.at, stale: r.stale, state: "ok" });
      changed(first ? undefined : [...byId.values()].filter((t) => t.shown?.offers.some((o) => o.userAssets.some((a) => need.has(a.assetId)))).map((t) => t.id));
    }
  })().finally(() => { pricing = null; });
}
/** Rolimons did not answer just now, and nobody is asking it. */
export const noValues = (): boolean => values.state === "failed" || (!pricing && Date.now() < askAt);
/** May Rolimons be asked now? */
export const mayAsk = (): boolean => Date.now() >= askAt;
const missing = (d: TradeDetail): boolean => d.offers.some((o) => o.userAssets.some((a) => !known.has(a.assetId)));
/** Do we have what the user wants this trade judged by? Without this no rule may say anything about value. Bundles alone wait for none, because Rolimons lists no bundles; but not while it is down, for then RAP would judge them. */
export const judging = (ctx: View, d: TradeDetail): boolean => !ctx.get("trades.rolimons") || (values.state !== "failed" && d.offers.every((o) => !o.userAssets.length)) || (values.state === "ok" && !missing(d));
/** Did Rolimons answer about it? "Not listed" is an answer too. */
export const isKnown = (assetId: number): boolean => known.has(assetId);
/** 0, unknown, until Rolimons answered: RAP must not pass for a value. */
export const worthOf = (a: TradeAsset): number => (isKnown(a.assetId) ? itemWorth(values.items.get(a.assetId), a.recentAveragePrice).amount : 0);
/** What a list says of each thing on one side. A bundle has only its RAP, so by Value that word stands with it. */
export type Line = { kind: "assets" | "bundles/thumbnails"; id: number; name: string; serial: number | null; price: string };
export function linesOf(o: TradeOffer, basis: Basis): Line[] {
  const price = (n: number | null | undefined, before = "") => (n ? before + robux(n) : "No price");
  return [...o.userAssets.map((a): Line => ({ kind: "assets", id: a.assetId, name: a.name || `Item ${a.assetId}`, serial: a.serialNumber || null, price: price(basis === "value" ? worthOf(a) : a.recentAveragePrice) })),
    ...o.bundles.map((b): Line => ({ kind: "bundles/thumbnails", id: b.id, name: b.name || `Bundle ${b.id}`, serial: b.serialNumber || null, price: price(b.recentAveragePrice, basis === "value" ? "RAP " : "") }))];
}
export const isProjected = (assetId: number): boolean => values.state === "ok" && values.items.get(assetId)?.projected === true;
export const prices = (ctx: View): PriceOpts => ({ afterTax: ctx.get("trades.robuxAfterTax"), ...(ctx.get("trades.rolimons") && (values.state === "ok" || values.state === "waiting") ? { worthOf, basis: ctx.get("trades.valueBasis") === "rap" ? "rap" : "value" } : {}) });
/** null while its details or its values are on the way. A trade of nothing but bundles waits for no values. */
export function verdict(ctx: View, d: TradeDetail | null): Summary | null {
  return d && (!ctx.get("trades.rolimons") || !missing(d) || (values.state !== "waiting" && !pricing)) ? summarize(d, me, ctx.get("trades.fairBand"), prices(ctx)) : null;
}

// Short copies in this tab's sessionStorage, so a reload doesn't read every trade again. Roblox's scripts can edit them: for looking only.
type SlimItem = [id: number, rap: number | null, serial: number | null, name: string];
/** Given, its bundles, its Robux, and the same of what is taken. */
type Slim = { g: SlimItem[]; gb: SlimItem[]; gr: number | null; t: SlimItem[]; tb: SlimItem[]; tr: number | null };
const short = new Map<number, TradeDetail>(), KEPT = 300;
let slims: Record<string, Slim> = {}, saving = false;
const key = () => `rx.tn.d.${me ?? 0}`;
function recall(uid: number): void {
  try { slims = JSON.parse(sessionStorage.getItem(key()) ?? "{}") as Record<string, Slim>; } catch { slims = {}; }
  const rest = ([, rap, serial, name]: SlimItem) => ({ recentAveragePrice: rap, serialNumber: serial, name });
  const offer = (user: number, assets: SlimItem[], bundles: SlimItem[], robux: number | null): TradeOffer => ({ user: { id: user, name: "" }, robux, userAssets: assets.map((i) => ({ id: "", assetId: i[0], ...rest(i) })), bundles: bundles.map((i) => ({ id: i[0], copy: "", ...rest(i) })) });
  for (const [id, s] of Object.entries(slims)) {
    try { short.set(Number(id), { id: Number(id), offers: [offer(uid, s.g, s.gb, s.gr), offer(-1, s.t, s.tb, s.tr)] }); } catch { delete slims[id]; } // no list of bundles, as from before we read them: asked for again
  }
}
function remember(d: TradeDetail): void {
  const s = sidesOf(d, me);
  if (!s) return;
  const slim = (id: number, i: TradeAsset | TradeBundle): SlimItem => [id, i.recentAveragePrice || null, i.serialNumber || null, i.name.slice(0, 60)];
  const assets = (o: TradeOffer) => o.userAssets.map((a) => slim(a.assetId, a)), bundles = (o: TradeOffer) => o.bundles.map((b) => slim(b.id, b));
  slims[d.id] = { g: assets(s.mine), gb: bundles(s.mine), gr: s.mine.robux, t: assets(s.theirs), tb: bundles(s.theirs), tr: s.theirs.robux };
  if (saving) return;
  saving = true;
  setTimeout(() => {
    saving = false;
    slims = Object.fromEntries(Object.entries(slims).slice(-KEPT));
    try { sessionStorage.setItem(key(), JSON.stringify(slims)); } catch { /* full: this page still has them */ }
  }, 500);
}
