// Transactions, private servers and Rolimons as the economy tools show them. trades-money and servers have readers for the same answers, but
// their public files need a page (area file, Needs).
import { savedTable } from "../../../trades-money/public";
import type { Fetch } from "../../worker/roblox";
import { isObj, type Obj, posInt, robux } from "../../worker/value";
import { str } from "../kit";

// ── transactions ──
export type Tx = { key: string; id: string | number | null; at: number; type: string; subtype: string; name: string; itemId: number | null; itemType: string; counterparty: string; place: string; amount: number; currency: string; pending: boolean };
const OUT = ["Purchase", "AdSpend", "DevEx", "IndividualToGroup", "RobloxSelectTransfer"];
const IN = ["Sale", "AffiliateSale", "AffiliatePayout", "GroupPayout", "CurrencyPurchase", "PremiumStipend", "EngagementPayout", "GroupEngagementPayout", "CSAdjustment", "AdsRevsharePayout", "GroupAdsRevsharePayout",
  "SubscriptionsRevsharePayout", "GroupSubscriptionsRevsharePayout", "PublishingAdvanceRebates", "LicensingPayment", "PrivateServerEngagementPayout"];
const o = (v: unknown): Obj => isObj(v) ? v : {};
/** null: without a type, a date or an amount it can't be counted. Roblox sends some purchases without a minus. */
export function transaction(r: Obj): Tx | null {
  const type = r.transactionType, at = Date.parse(str(r.created)), n = o(r.currency).amount, d = o(r.details);
  if (typeof type !== "string" || !Number.isFinite(at) || typeof n !== "number" || !Number.isFinite(n)) return null;
  const id = str(r.idHash) || (typeof r.id === "number" ? r.id : null);
  return {
    key: String(id ?? `${type}|${str(r.created)}|${String(d.id ?? "")}|${n}`), id, at, type, subtype: str(r.transactionSubtype), name: str(d.name), itemId: typeof d.id === "number" ? d.id : null, itemType: str(d.type),
    counterparty: str(o(r.agent).name), place: str(o(d.place).name), amount: OUT.includes(type) ? -Math.abs(n) : IN.includes(type) ? Math.abs(n) : n, currency: str(o(r.currency).type), pending: !!r.isPending,
  };
}
/** Newest first. Two sales can share time and amount, so only Roblox's own id says that a row came twice. */
export function transactions(rows: Obj[]): { tx: Omit<Tx, "id">[]; unreadable: number } {
  const all = rows.map(transaction), seen = new Set<string | number>(), tx: Omit<Tx, "id">[] = [];
  for (const t of all) {
    if (!t || (t.id !== null && seen.has(t.id))) continue;
    if (t.id !== null) seen.add(t.id);
    const { id: _, ...row } = t; tx.push(row);
  }
  return { tx: tx.sort((a, b) => b.at - a.at), unreadable: all.filter((t) => !t).length };
}

// ── private servers ──
export const NAME_MAX = 50;
/** null: a part is missing, so nothing may be changed from it. */
export function privateServer(raw: unknown) {
  if (!isObj(raw) || !isObj(raw.game) || !isObj(raw.game.rootPlace) || !isObj(raw.subscription) || !isObj(raw.permissions)) return null;
  const id = posInt(raw.id), root = Number(raw.game.rootPlace.id), s = raw.subscription, a = raw.permissions;
  if (!id || !Number.isSafeInteger(root)) return null;
  const users = (Array.isArray(a.users) ? a.users : []).filter((u): u is Obj => isObj(u) && !!posInt(u.id)).map((u) => ({ id: u.id as number, name: str(u.name), display: str(u.displayName) || str(u.name) }));
  return {
    id, name: str(raw.name), active: raw.active === true, link: str(raw.link), joinCode: str(raw.joinCode),
    game: { id: posInt(raw.game.id) ?? 0, name: str(raw.game.name), rootPlaceId: root },
    sub: { active: s.active === true, expired: s.expired === true, expirationDate: str(s.expirationDate), price: robux(s.price), canRenew: s.canRenew === true, insufficient: s.hasInsufficientFunds === true, priceChanged: s.hasPriceChanged === true },
    friendsAllowed: a.friendsAllowed === true, users,
  };
}

// ── Rolimons ──
export type Worth = { value: number | null; rap: number; name: string };
type Table = { at: number; items: Obj };
const OLD = 10 * 60_000, MAX_BYTES = 12_000_000, TRIED = "mcp.rolimons";
let mine: Table | null = null;
const amount = (v: unknown): number => typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;
/** null when the row looks different from what we know: a changed table must not give wrong numbers. */
function worth(r: unknown): Worth | null {
  return Array.isArray(r) && r.length >= 10 && typeof r[0] === "string" && [r[2], r[3], r[4]].every((n) => typeof n === "number") ? { name: r[0], rap: amount(r[2]), value: amount(r[3]) || null } : null;
}
/** The pages' saved table while it is fresh. Else one request in ten minutes, never while Rolimons told us to wait. Their table is never written from here. */
async function table(f: Fetch): Promise<Table | null> {
  const got = await chrome.storage.local.get("rx.rol.meta").catch(() => ({})) as Obj, meta = o(got["rx.rol.meta"]), items = await savedTable().catch(() => null), now = Date.now();
  const saved: Table | null = items && { at: Number(meta.fetchedAt) || 0, items };
  const best = saved && (!mine || saved.at >= mine.at) ? saved : mine;
  if (best && now - best.at < OLD) return best;
  const tried = Math.max(Number((await chrome.storage.session.get(TRIED))[TRIED]) || 0, Number(meta.lastAttempt) || 0);
  if (now < (Number(meta.backoffUntil) || 0) || (now >= tried && now - tried < OLD)) return best;
  await chrome.storage.session.set({ [TRIED]: now }); // first, so a worker that is stopped halfway does not ask again
  try {
    const res = await f("https://api.rolimons.com/items/v2/itemdetails", { credentials: "omit", signal: AbortSignal.timeout(20_000) });
    if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_BYTES) { await res.body?.cancel(); return best; }
    const d: unknown = await res.json();
    if (isObj(d) && d.success === true && isObj(d.items)) return mine = { at: now, items: d.items };
  } catch { /* the older table, if any */ }
  return best;
}
export async function rolimons(ids: number[], f: Fetch): Promise<Map<number, Worth>> {
  const t = await table(f);
  return new Map(ids.flatMap((id) => { const w = t && Object.hasOwn(t.items, id) ? worth(t.items[id]) : null; return w ? [[id, w] as const] : []; }));
}
