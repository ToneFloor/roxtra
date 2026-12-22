// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-118.js (MissingItemsModal ~8960-9100: per-item ticks, "Purchase All / Purchase Selected", results split into succeeded / refused / notSent / unknown), src/main-1.js:286171-286270 (purchase-resale body = purchase-item body + collectibleItemInstanceId + rentalOptionDays; resellers listing shape)
// "Copy outfit" (profiles, View outfits): pure logic only (no DOM, no network). Unit tested in test/unit/copyoutfit.test.mjs.
// The panel (content/copyOutfit.ts) feeds it Roblox's answers; the purchase runner below gets every network call injected,
// so the tests can prove the safety rules without a browser: nothing is bought for an excluded line, a Limited is only bought
// from a reseller when its own box was ticked, every line is re-read fresh right before its ONE purchase request, and the
// run stops at the first refusal, price change or unclear answer (an unclear answer is never retried).
import { classify, type PriceInfo } from "./outfitMath";
import { readOutcome, type Offer, type Outcome, type PurchaseRequest } from "./quickbuy";
import type { Look, WAsset } from "./avatareditor";

// ── Grouping ─────────────────────────────────────────────────────────────────
export type Group = "Accessories" | "Clothing" | "Head & face" | "Body" | "Animations" | "Emotes" | "Bundles" | "Other";
export const GROUP_ORDER: Group[] = ["Accessories", "Clothing", "Head & face", "Body", "Animations", "Emotes", "Bundles", "Other"];
const ACC = new Set([8, 41, 42, 43, 44, 45, 46, 47, 57, 58]);
const CLOTHES = new Set([2, 11, 12, 64, 65, 66, 67, 68, 69, 70, 71, 72]);
const HEAD = new Set([17, 18, 76, 77, 78, 79]);
const BODY = new Set([27, 28, 29, 30, 31]);
const ANIM = new Set([48, 49, 50, 51, 52, 53, 54, 55, 56]);
export function groupOf(typeId: number): Group {
  if (ACC.has(typeId)) return "Accessories";
  if (CLOTHES.has(typeId)) return "Clothing";
  if (HEAD.has(typeId)) return "Head & face";
  if (BODY.has(typeId)) return "Body";
  if (ANIM.has(typeId)) return "Animations";
  if (typeId === 61) return "Emotes";
  return "Other";
}
/** Parts Roblox sells only inside a bundle (body parts, heads, animation packs): a missing one is looked up as a bundle. */
export const BUNDLE_TYPES = new Set([17, 27, 28, 29, 30, 31, 48, 49, 50, 51, 52, 53, 54, 55, 56, 76, 77, 78, 79]);
/** Slots that are kept from your current avatar when the target's part is not owned (else the avatar would lose its body/head/animations). */
const KEEP_SLOT = BUNDLE_TYPES;

// ── Lines ────────────────────────────────────────────────────────────────────
export type Status = "owned" | "free" | "onsale" | "limited" | "offsale" | "unavailable" | "inbundle" | "unknown" | /** paid, but Roblox gave no clear answer: not offered */ "unclear";
export type Line = {
  key: string; kind: "Asset" | "Bundle"; id: number; name: string; typeId: number; group: Group;
  status: Status;
  /** shop price for onsale/free; lowest resale price for limited; null otherwise */
  price: number | null;
  owned: boolean | null;
  /** asset lines covered by a buyable bundle line: that bundle's key */
  via?: string;
  /** bundle lines: how many outfit items they cover */
  covers?: number;
};
export const lineKey = (kind: "Asset" | "Bundle", id: number) => `${kind}:${id}`;

const pos = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;

/** One catalog details row + ownership -> status. `owned` null = could not check (treated as not owned, never as owned). */
export function statusOf(row: PriceInfo | null | undefined, owned: boolean | null): { status: Status; price: number | null } {
  const c = classify(row);
  if (owned === true) return { status: "owned", price: c.kind === "limited" ? lowestResale(row) : c.price };
  switch (c.kind) {
    case "free": return { status: "free", price: 0 };
    case "onsale": return { status: "onsale", price: c.price };
    case "limited": return { status: "limited", price: lowestResale(row) };
    case "offsale": return { status: "offsale", price: null };
    default: return { status: "unavailable", price: null }; // the catalog has no row: deleted, moderated or not sold
  }
}
const lowestResale = (row: PriceInfo | null | undefined): number | null => (pos(row?.lowestResalePrice) ? row!.lowestResalePrice! : pos(row?.lowestPrice) ? row!.lowestPrice! : null);

export type TargetItem = { id: number; name: string; typeId: number };
/** The target's items (assets + emotes) as lines. */
export function buildLines(items: TargetItem[], rows: Map<number, PriceInfo>, owned: Map<number, boolean | null>): Line[] {
  const seen = new Set<number>();
  const out: Line[] = [];
  for (const it of items) {
    if (seen.has(it.id)) continue;
    seen.add(it.id);
    const s = statusOf(rows.get(it.id), owned.has(it.id) ? owned.get(it.id)! : null);
    out.push({ key: lineKey("Asset", it.id), kind: "Asset", id: it.id, name: rows.get(it.id)?.name || it.name, typeId: it.typeId, group: groupOf(it.typeId), owned: owned.get(it.id) ?? null, ...s });
  }
  return out;
}

export type BundleInfo = { id: number; name: string; row: PriceInfo | null; owned: boolean | null; assetIds: number[] };
/** Missing parts that only come in a bundle: add the bundle as its own line and point the parts at it. Only bundles you can buy
 *  (or own) cover parts; an off-sale bundle leaves its parts as they were. Pure: the bundles were looked up by the caller. */
export function attachBundles(lines: Line[], bundles: BundleInfo[]): Line[] {
  const out = lines.map((l) => ({ ...l }));
  for (const b of bundles) {
    const s = statusOf(b.row, b.owned);
    if (s.status === "limited" || s.status === "offsale" || s.status === "unavailable") continue;
    const inside = new Set(b.assetIds);
    const parts = out.filter((l) => l.kind === "Asset" && l.status !== "owned" && !l.via && inside.has(l.id) && l.status !== "onsale" && l.status !== "free");
    if (!parts.length) continue;
    const key = lineKey("Bundle", b.id);
    if (out.some((l) => l.key === key)) continue;
    for (const p of parts) { p.status = "inbundle"; p.via = key; }
    out.push({ key, kind: "Bundle", id: b.id, name: b.row?.name || b.name, typeId: 0, group: "Bundles", owned: b.owned, covers: parts.length, ...s });
  }
  return out;
}

/** Missing (not owned) asset lines whose parts should be looked up as bundles, at most `max`. */
export const bundleCandidates = (lines: Line[], max = 8): number[] =>
  lines.filter((l) => l.kind === "Asset" && l.owned !== true && BUNDLE_TYPES.has(l.typeId) && (l.status === "offsale" || l.status === "unavailable")).slice(0, max).map((l) => l.id);

// ── Totals ───────────────────────────────────────────────────────────────────
export type Totals = {
  /** outfit items (bundle lines not counted) */
  items: number; owned: number;
  /** buyable now from the shop (on sale or free), not owned: asset lines + bundle lines */
  missing: Line[]; missingRobux: number;
  /** estimated total with Plus (null when Plus does not apply to any of them) */
  plusRobux: number | null; plusAssumed: boolean;
  limiteds: Line[];
  cantBuy: Line[];
  balance: number | null; after: number | null;
};
export type PlusFn = (price: number) => { plus: number; assumed: boolean } | null;
export function totals(lines: Line[], balance: number | null, plusOf: PlusFn | null = null): Totals {
  const items = lines.filter((l) => l.kind === "Asset");
  const missing = lines.filter((l) => l.owned !== true && (l.status === "onsale" || l.status === "free"));
  const missingRobux = missing.reduce((s, l) => s + (l.price ?? 0), 0);
  let plus = 0, any = false, assumed = false;
  for (const l of missing) {
    const q = plusOf && pos(l.price) ? plusOf(l.price) : null;
    if (q && q.plus < l.price!) { plus += q.plus; any = true; assumed ||= q.assumed; } else plus += l.price ?? 0;
  }
  return {
    items: items.length, owned: items.filter((l) => l.status === "owned").length,
    missing, missingRobux, plusRobux: any ? plus : null, plusAssumed: assumed,
    limiteds: lines.filter((l) => l.status === "limited" && l.owned !== true),
    cantBuy: lines.filter((l) => l.owned !== true && (l.status === "offsale" || l.status === "unavailable" || l.status === "unknown")),
    balance, after: balance === null ? null : balance - missingRobux,
  };
}

// ── Purchase plan ────────────────────────────────────────────────────────────
export type BuyLine = { key: string; kind: "Asset" | "Bundle"; id: number; name: string; expected: number; resale: boolean };
/** What "Buy missing" would buy: every missing shop line not excluded, plus each Limited whose resale box was ticked (only those). */
export function buyPlan(lines: Line[], excluded: ReadonlySet<string>, resaleOptIn: ReadonlySet<string>): BuyLine[] {
  const out: BuyLine[] = [];
  for (const l of lines) {
    if (l.owned === true || excluded.has(l.key)) continue;
    if ((l.status === "onsale" || l.status === "free") && typeof l.price === "number") out.push({ key: l.key, kind: l.kind, id: l.id, name: l.name, expected: l.price, resale: false });
    else if (l.status === "limited" && l.kind === "Asset" && resaleOptIn.has(l.key) && pos(l.price)) out.push({ key: l.key, kind: "Asset", id: l.id, name: l.name, expected: l.price, resale: true });
  }
  return out;
}
export const planRobux = (p: BuyLine[]) => p.reduce((s, l) => s + l.expected, 0);
export const MAX_ITEMS = 30;
/** Over the hard cap (item count or the user's Robux cap): the caller must ask a second time. */
export function overCap(p: BuyLine[], robuxCap: number, maxItems = MAX_ITEMS): string[] {
  const why: string[] = [];
  if (p.length > maxItems) why.push(`${p.length} items is more than ${maxItems}`);
  const t = planRobux(p);
  if (robuxCap > 0 && t > robuxCap) why.push(`R$ ${t.toLocaleString("en-US")} is more than your limit of R$ ${robuxCap.toLocaleString("en-US")}`);
  return why;
}

// ── Resale ───────────────────────────────────────────────────────────────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type Listing = { price: number; collectibleProductId: string; collectibleItemInstanceId: string; sellerId: number; sellerType: "User" | "Group" };
/** GET apis.roblox.com/marketplace-sales/v1/item/{collectibleItemId}/resellers -> the cheapest readable listing. */
export function cheapestListing(resp: unknown): Listing | null {
  const data = (resp as { data?: unknown } | null)?.data;
  let best: Listing | null = null;
  for (const r of Array.isArray(data) ? data : []) {
    const x = r as Record<string, unknown>, s = (x?.seller ?? {}) as Record<string, unknown>;
    if (!x || !pos(x.price) || !Number.isInteger(x.price) || typeof x.collectibleProductId !== "string" || !UUID.test(x.collectibleProductId)
      || typeof x.collectibleItemInstanceId !== "string" || !UUID.test(x.collectibleItemInstanceId) || !pos(s.sellerId)) continue;
    const l: Listing = { price: x.price as number, collectibleProductId: x.collectibleProductId, collectibleItemInstanceId: x.collectibleItemInstanceId, sellerId: s.sellerId as number, sellerType: s.sellerType === "Group" ? "Group" : "User" };
    if (!best || l.price < best.price) best = l;
  }
  return best;
}
/** The one resale request (only ever built for a Limited the user ticked). */
export function resaleRequest(collectibleItemId: string, l: Listing, purchaserId: number, key: string): PurchaseRequest {
  if (!UUID.test(collectibleItemId) || !UUID.test(key) || !pos(purchaserId)) throw new Error("bad resale ids");
  return {
    url: `https://apis.roblox.com/marketplace-sales/v1/item/${collectibleItemId}/purchase-resale`, collectible: true,
    body: {
      collectibleItemId, expectedCurrency: 1, expectedPrice: l.price, expectedPurchaserId: String(purchaserId), expectedPurchaserType: "User",
      expectedSellerId: l.sellerId, expectedSellerType: l.sellerType, idempotencyKey: key, collectibleProductId: l.collectibleProductId,
      collectibleItemInstanceId: l.collectibleItemInstanceId, rentalOptionDays: null,
    },
  };
}

// ── The purchase runner ──────────────────────────────────────────────────────
/** A fresh re-read of one line right before it is bought. */
export type Quote =
  | { ok: true; owned: boolean; price: number; request: (purchaserId: number, key: string) => PurchaseRequest; offer?: Offer }
  | { ok: false; owned?: boolean; /** an earlier payment for it has no clear answer yet */ unclear?: boolean; message: string };
export type RunDeps = {
  /** who is signed in right now (never cached) */
  viewer: () => Promise<number | null>;
  quote: (l: BuyLine) => Promise<Quote>;
  balance: () => Promise<number | null>;
  /** sends the request ONCE; returns what came of it, or Roblox's HTTP status (0 = no answer) and body */
  send: (r: PurchaseRequest, l: BuyLine) => Promise<Outcome | { status: number; body: unknown }>;
  newKey: () => string;
  stopped: () => boolean;
  progress: (key: string, state: LineState, text: string) => void;
};
export type LineState = "checking" | "buying" | "bought" | "skipped" | "failed" | "notsent" | "unknown";
export type RunResult = { bought: string[]; skipped: string[]; failed: string | null; unknown: string | null; notSent: string[]; stoppedByUser: boolean; reason: string | null };

const R$ = (n: number) => (n === 0 ? "Free" : `R$ ${n.toLocaleString("en-US")}`);
export async function runPurchases(plan: BuyLine[], expectedViewer: number, d: RunDeps): Promise<RunResult> {
  const res: RunResult = { bought: [], skipped: [], failed: null, unknown: null, notSent: [], stoppedByUser: false, reason: null };
  const rest = (i: number) => { for (const l of plan.slice(i)) { res.notSent.push(l.key); d.progress(l.key, "notsent", "Not sent"); } };
  for (let i = 0; i < plan.length; i++) {
    const l = plan[i];
    if (d.stopped()) { res.stoppedByUser = true; res.reason = "Stopped."; rest(i); break; }
    d.progress(l.key, "checking", "Checking price…");
    const stop = (state: "failed" | "unknown", text: string) => {
      if (state === "failed") res.failed = l.key; else res.unknown = l.key;
      res.reason = `${l.name}: ${text}`;
      d.progress(l.key, state, text);
      rest(i + 1);
    };
    let q: Quote;
    try {
      if (await d.viewer() !== expectedViewer) { stop("failed", "Your Roblox account changed. Nothing was bought."); break; }
      q = await d.quote(l);
    } catch { stop("failed", "Could not re-read this item. Nothing was bought."); break; }
    if (q.ok ? q.owned : q.owned === true) { res.skipped.push(l.key); d.progress(l.key, "skipped", (!q.ok && q.message) || "You own it already"); continue; }
    if (!q.ok) { stop(q.unclear ? "unknown" : "failed", q.message); break; }
    if (q.price !== l.expected) { stop("failed", `The price changed from ${R$(l.expected)} to ${R$(q.price)}. Nothing was bought.`); break; }
    const bal = await d.balance().catch(() => null);
    if (bal === null) { stop("failed", "Could not read your Robux balance. Nothing was bought."); break; }
    if (bal < q.price) { stop("failed", `Not enough Robux (balance R$ ${bal.toLocaleString("en-US")}). Nothing was bought.`); break; }
    if (d.stopped()) { res.stoppedByUser = true; res.reason = "Stopped."; rest(i); break; }
    let req: PurchaseRequest;
    try { req = q.request(expectedViewer, d.newKey()); } catch { stop("failed", "Roblox's answer had ids we cannot use. Nothing was bought."); break; }
    d.progress(l.key, "buying", "Buying…");
    let out: Outcome;
    try { const r = await d.send(req, l); out = "kind" in r ? r : readOutcome(r.status, r.body); } catch { out = readOutcome(0, null); }
    if (out.kind === "bought") { res.bought.push(l.key); d.progress(l.key, "bought", out.pending ? "Bought (Roblox is finishing it)" : `Bought for ${R$(q.price)}`); continue; }
    if (out.kind === "refused" && out.owned) { res.skipped.push(l.key); d.progress(l.key, "skipped", out.code === "Paid" ? out.message : "You own it already"); continue; }
    stop(out.kind === "unknown" ? "unknown" : "failed", out.message);
    break;
  }
  return res;
}

// ── Wearing with what you own ────────────────────────────────────────────────
/** The target look with only owned items. Where the target has a body part, head or animation you do not own, your current one
 *  of that slot stays (else the avatar would lose its body or walk). Colours, scales and R6/R15 are copied as they are. */
export function ownedLook(target: Look, owned: ReadonlySet<number>, cur: Look): { look: Look; left: WAsset[]; kept: WAsset[] } {
  const have = target.assets.filter((a) => owned.has(a.id));
  const left = target.assets.filter((a) => !owned.has(a.id));
  const haveSlots = new Set(have.map((a) => a.assetType.id));
  const leftSlots = new Set(left.map((a) => a.assetType.id).filter((t) => KEEP_SLOT.has(t) && !haveSlots.has(t)));
  const kept = cur.assets.filter((a) => leftSlots.has(a.assetType.id));
  return { look: { type: target.type, colors: target.colors, scales: target.scales, assets: [...have, ...kept] }, left, kept };
}

/** Emotes on GET avatar.roblox.com/v2/avatar/users/{id}/avatar: [{assetId, assetName, position}]. */
export function emotesOf(raw: unknown): TargetItem[] {
  const e = (raw as { emotes?: unknown } | null)?.emotes;
  return (Array.isArray(e) ? e : []).flatMap((x) => {
    const r = x as Record<string, unknown>;
    return pos(r?.assetId) && Number.isSafeInteger(r.assetId) ? [{ id: r.assetId as number, name: typeof r.assetName === "string" && r.assetName ? r.assetName : `#${r.assetId}`, typeId: 61 }] : [];
  });
}
