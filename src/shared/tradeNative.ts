// Pure logic for ROXTRA's layer on Roblox's own trade page (content/tradesNative.ts) and the Completed history stats of
// Trade insights (content/trades.ts). No DOM, no network: verified by test/unit/tradenative.test.mjs.
// Prices come from the Rolimons table (shared/rolimons.ts): Value when Rolimons values the item, else its RAP.
import { demandLabel, itemWorth, trendLabel, type Basis, type RolimonsItem } from "./rolimons";
import { robuxAfterTax } from "./trade";

export type ItemInfo = { value: number | null; rap: number | null; worth: number; demand: string | null; trend: string | null; flags: string[] };
/** What ROXTRA shows under one item card. `rap` = Roblox's RAP when the page or the trade API gave it, else Rolimons' copy. */
export function itemInfo(it: RolimonsItem | undefined, rap: number | null = null): ItemInfo {
  const r = rap && rap > 0 ? rap : it?.rap && it.rap > 0 ? it.rap : null;
  const flags = it ? [it.projected && "Projected", it.rare && "Rare", it.hyped && "Hyped"].filter((x): x is string => !!x) : [];
  return { value: it?.value ?? null, rap: r, worth: itemWorth(it, r).amount, demand: it ? demandLabel(it.demand) : null, trend: it ? trendLabel(it.trend) : null, flags };
}

export type SideSum = { items: number; value: number; rap: number; robux: number; robuxNet: number; unknownValue: number; unknownRap: number };
/** Totals of one side. `receiving` = the viewer receives this side, so its Robux counts after Roblox's 30% fee. */
export function sideSum(infos: ItemInfo[], robux: number, receiving: boolean): SideSum {
  const s: SideSum = { items: infos.length, value: 0, rap: 0, robux: Math.max(0, robux || 0), robuxNet: 0, unknownValue: 0, unknownRap: 0 };
  for (const i of infos) {
    if (i.worth > 0) s.value += i.worth; else s.unknownValue++;
    if (i.rap) s.rap += i.rap; else s.unknownRap++;
  }
  s.robuxNet = receiving ? robuxAfterTax(s.robux) : s.robux;
  return s;
}

export type Outcome = { basis: Basis; gave: number; got: number; diff: number; pct: number | null; verdict: "win" | "fair" | "loss" | "unknown" };
/** Win or loss for the viewer on `basis` (Robux included, received Robux after the fee). Unknown when an item has no price on that basis. */
export function outcome(gave: SideSum, got: SideSum, basis: Basis, fairBandPct = 5): Outcome {
  const tot = (s: SideSum) => (basis === "value" ? s.value : s.rap) + s.robuxNet;
  const g = tot(gave), r = tot(got), diff = r - g;
  const pct = g > 0 ? (diff / g) * 100 : null;
  const unknown = basis === "value" ? gave.unknownValue + got.unknownValue : gave.unknownRap + got.unknownRap;
  const verdict = unknown > 0 ? "unknown" : pct === null ? (r > 0 ? "win" : "fair") : pct > fairBandPct ? "win" : pct < -fairBandPct ? "loss" : "fair";
  return { basis, gave: g, got: r, diff, pct, verdict };
}

const R = (n: number) => `R$ ${Math.round(Math.abs(n)).toLocaleString("en-US")}`;
/** "+R$ 1,200 (+12%)", "-R$ 300 (-5%)", "R$ 0 (0%)". */
export function signed(diff: number, pct: number | null): string {
  const s = diff > 0 ? "+" : diff < 0 ? "-" : "";
  return `${s}${R(diff)}${pct === null ? "" : ` (${pct > 0 ? "+" : ""}${Math.round(pct)}%)`}`;
}
/** Short chip for a trade list row: "W +12%", "L -8%", "Fair", "?". */
export function chipLabel(o: Outcome): string {
  if (o.verdict === "unknown") return "?";
  if (o.verdict === "fair") return "Fair";
  const p = o.pct === null ? signed(o.diff, null) : `${o.pct > 0 ? "+" : ""}${Math.round(o.pct)}%`;
  return `${o.verdict === "win" ? "W" : "L"} ${p}`;
}

// ── Reading Roblox's page (text only) ────────────────────────────────────────
/** Which side a heading names: "Items you gave" / "Items you will give" -> give; "Items you received" / "... will receive" -> get. */
export function sideOfHeading(text: string): "give" | "get" | null {
  const t = text.replace(/\s+/g, " ").trim().toLowerCase();
  if (!/^items? you\b/.test(t) || t.length > 40) return null;
  if (/\b(gave|give|giving|offer(ed|ing)?)\b/.test(t)) return "give";
  if (/\b(received|receive|receiving|get|got|getting|request(ed)?)\b/.test(t)) return "get";
  return null;
}
/** "Trade with Bob" -> "Bob". */
export const partnerOf = (text: string): string | null => /^trade with\s+(.{1,40})$/i.exec(text.replace(/\s+/g, " ").trim())?.[1]?.replace(/^@/, "") ?? null;
/** Roblox's tab names (new and old) -> the trades API list. */
export function tabType(text: string): "Inbound" | "Outbound" | "Completed" | "Inactive" | null {
  const t = text.replace(/\s+/g, " ").trim().toLowerCase();
  return ({ received: "Inbound", inbound: "Inbound", sent: "Outbound", outbound: "Outbound", completed: "Completed", closed: "Inactive", inactive: "Inactive" } as const)[t as "received"] ?? null;
}
/** A whole number out of Roblox's text ("1,234", "R$ 1,234", "1.234"); null when there is none. Abbreviations ("1.2K") are not read: never guess. */
export function wholeNumber(text: string): number | null {
  const t = text.replace(/\s+/g, " ").trim();
  if (/\d[.,]?\d*\s*[kmb]\+?\b/i.test(t)) return null;
  const m = /\d{1,3}(?:[,.\u00a0\u202f]\d{3})+|\d+/.exec(t);
  return m ? Number(m[0].replace(/[^\d]/g, "")) : null;
}
/** Asset id of a catalog link (`/catalog/123/...`, any locale prefix, absolute or relative). */
export const assetIdOf = (href: string | null | undefined): number | null => {
  const m = /\/catalog\/(\d{1,15})(?:[/?#]|$)/i.exec(href ?? "");
  const n = m ? Number(m[1]) : 0;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

/**
 * Trade list rows -> trade ids. `rows` are the rows' texts in page order, `trades` the API list in its order (newest first, like the
 * page). Each trade takes the first free row that names its partner (username, @username or display name); names that are a
 * substring of a longer name on the same row still match, so rows are taken in order to keep two trades with one partner apart.
 */
export function matchRows(rows: string[], trades: { id: number; user: { name: string; displayName?: string } }[]): Map<number, number> {
  const out = new Map<number, number>(), used = new Set<number>();
  const low = rows.map((r) => r.toLowerCase());
  for (const t of trades) {
    const names = [t.user.name, t.user.displayName].filter((x): x is string => !!x && x.length >= 3).map((x) => x.toLowerCase());
    if (!names.length) continue;
    const i = low.findIndex((r, k) => !used.has(k) && names.some((n) => r.includes(n)));
    if (i >= 0) { used.add(i); out.set(i, t.id); }
  }
  return out;
}

// ── Completed history ────────────────────────────────────────────────────────
export type HistoryPoint = { id: number; at: string; diff: number | null; partner: string };
export type History = { count: number; counted: number; net: number; wins: number; losses: number; best: HistoryPoint | null; worst: HistoryPoint | null; series: { t: number; cum: number }[] };
/** Net profit over time (oldest first), best and worst trade. Trades without a price on the basis (`diff` null) are counted but not summed. */
export function history(points: HistoryPoint[]): History {
  const h: History = { count: points.length, counted: 0, net: 0, wins: 0, losses: 0, best: null, worst: null, series: [] };
  const sorted = points.filter((p) => p.diff !== null && Number.isFinite(Date.parse(p.at))).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  for (const p of sorted) {
    const d = p.diff!;
    h.counted++; h.net += d;
    if (d > 0) h.wins++; else if (d < 0) h.losses++;
    if (!h.best || d > h.best.diff!) h.best = p;
    if (!h.worst || d < h.worst.diff!) h.worst = p;
    h.series.push({ t: Date.parse(p.at), cum: h.net });
  }
  return h;
}
/** SVG path of the running total in a w x h box (with a zero line at `zero`), or "" for fewer than two points. */
export function sparkPath(series: { t: number; cum: number }[], w: number, hgt: number): { d: string; zero: number } {
  if (series.length < 2) return { d: "", zero: hgt / 2 };
  const t0 = series[0].t, t1 = series[series.length - 1].t;
  const lo = Math.min(0, ...series.map((p) => p.cum)), hi = Math.max(0, ...series.map((p) => p.cum));
  const x = (t: number, i: number) => (t1 > t0 ? ((t - t0) / (t1 - t0)) * w : (i / (series.length - 1)) * w);
  const y = (v: number) => (hi > lo ? hgt - ((v - lo) / (hi - lo)) * hgt : hgt / 2);
  const f = (n: number) => String(Math.round(n * 10) / 10);
  return { d: series.map((p, i) => `${i ? "L" : "M"}${f(x(p.t, i))} ${f(y(p.cum))}`).join(""), zero: Math.round(y(0) * 10) / 10 };
}

// ── Item card line and list rows (2026-12-18 live fixes) ─────────────────────
/** Short amount for the one-line item info under Roblox's fixed-height card: full up to 99,999, then "123K" / "1.2M". */
export function shortAmount(n: number): string {
  const a = Math.round(Math.abs(n));
  if (a < 100_000) return a.toLocaleString("en-US");
  if (a < 1_000_000) return `${Math.round(a / 1000)}K`;
  return `${+(a / 1e6).toFixed(a < 1e7 ? 2 : 1)}M`;
}
/** Everything ROXTRA knows about an item, for the card line's tooltip (the line itself only fits Value + one chip). */
export function itemTitle(info: ItemInfo): string {
  const f = (n: number | null) => (n ? `R$ ${Math.round(n).toLocaleString("en-US")}` : "none");
  return [`Rolimons Value: ${f(info.value)}`, `RAP: ${info.rap ? f(info.rap) : "?"}`, info.demand && `Demand: ${info.demand}`, info.trend && `Trend: ${info.trend}`,
    info.flags.length ? `Flags: ${info.flags.join(", ")}` : null, "Click to open on Rolimons"].filter(Boolean).join("\n");
}
/** A name as list rows show it: lower case, no leading "@", spaces folded. */
export const normName = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim().replace(/^@/, "").toLowerCase();
/** Partner names to look for in the list rows (username and display name, 3+ letters). */
export function partnerNames(trades: { user: { name?: string; displayName?: string } }[]): Set<string> {
  const out = new Set<string>();
  for (const t of trades) for (const n of [t.user.name, t.user.displayName]) { const k = normName(n); if (k.length >= 3) out.add(k); }
  return out;
}
/** Trade list users Roblox returned without a name or display name (ids to resolve with users.roblox.com/v1/users). */
export const namelessUsers = (trades: { user: { id: number; name?: string; displayName?: string } }[]): number[] =>
  [...new Set(trades.filter((t) => t.user?.id > 0 && (!t.user.name || !t.user.displayName)).map((t) => t.user.id))];
/** Which trades list a row's status text belongs to, when no tab says it is selected. */
export function tabOfStatus(text: string): "Inbound" | "Outbound" | "Completed" | "Inactive" | null {
  const t = normName(text);
  if (t === "completed") return "Completed";
  if (/^(declined|expired|countered|cancell?ed|rejected)$/.test(t)) return "Inactive";
  return null;
}
