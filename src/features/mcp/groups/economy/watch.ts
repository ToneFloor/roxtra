// roxtra_watch: remembers a price, an asset or the inbound trades, and tells what changed since the last check. Nothing runs by itself.
import { update } from "../../../../core/lock";
import type { Fetch } from "../../worker/roblox";
import { type Failure, isObj, type Obj, ok, onlyOne, posInt } from "../../worker/value";
import { ask, check, objectOf, stop, type Tools, wrong } from "../kit";

type Kind = "item" | "asset" | "trades";
type Target = { kind: Kind; itemType?: string; targetId?: number };
type Watch = Target & { id: string; at: number; last: Obj };
const KEY = "eco.watches", MAX = 50;
const FIELDS = ["name", "price", "lowestPrice", "lowestResalePrice", "priceStatus", "unitsAvailableForConsumption", "isOffSale", "offSaleDeadline"];
const listOf = (v: unknown): Watch[] => v === undefined ? [] : Array.isArray(v) ? v : stop("bad_storage", "The saved watches cannot be read. Nothing was changed.");
const saved = async (): Promise<Watch[]> => listOf((await chrome.storage.local.get(KEY))?.[KEY]);
/** Changes the list as one step, so a watch that is added meanwhile is kept. */
const change = (run: (now: Watch[]) => Watch[]) => update([KEY], (have) => ({ [KEY]: run(listOf(have[KEY])) }));

const CATALOG = "https://catalog.roblox.com/v1/catalog/items/details", ASSETS = "https://itemconfiguration.roblox.com/v1/creations/get-asset-details", TRADES = "https://trades.roblox.com/v1/trades/Inbound";
const itemOf = (w: Target) => ({ itemType: w.itemType ?? "Asset", id: w.targetId! });
/** Every target's state now, with one request per kind (50 watches were 50 requests, one after the other). */
async function look(list: readonly Target[], f: Fetch): Promise<(Obj | Failure)[]> {
  const of = (...kinds: Kind[]) => list.filter((w) => kinds.includes(w.kind)), things = of("item", "asset"), assets = of("asset");
  const none = { ok: true as const, data: null };
  const [items, details, count, newest] = await Promise.all([
    things.length ? ask(CATALOG, f, { method: "POST", body: { items: [...new Map(things.map((w) => [JSON.stringify(itemOf(w)), itemOf(w)])).values()] } }) : none,
    assets.length ? ask(ASSETS, f, { method: "POST", body: { AssetIds: [...new Set(assets.map((w) => w.targetId))] } }) : none,
    of("trades").length ? ask(`${TRADES}/count`, f) : none, of("trades").length ? ask(`${TRADES}?limit=10&sortOrder=Desc`, f) : none,
  ]);
  const gone = (what: string): Failure => ({ ok: false, code: "bad_response", error: `Roblox did not return this ${what}.` });
  const rows = (v: unknown): Obj[] => Array.isArray(v) ? v.filter(isObj) : [];
  const item = (w: Target): Obj | Failure => {
    if (!items.ok) return items;
    const { itemType, id } = itemOf(w), row = rows(objectOf(items).data).find((r) => posInt(r.id) === id && (r.itemType === undefined || r.itemType === itemType));
    return row ? Object.fromEntries(FIELDS.filter((k) => k in row).map((k) => [k, row[k]])) : gone("item");
  };
  return list.map((w) => {
    if (w.kind === "item") return item(w);
    // half an answer is none: stored as what was there, the next check would tell changes that never happened
    if (w.kind === "trades") return !count.ok ? count : !newest.ok ? newest : { count: objectOf(count).count ?? null, newest: rows(objectOf(newest).data).map((t) => t.id) };
    if (!details.ok) return details;
    if (!items.ok) return items;
    const all = rows(details.data), row = all.find((r) => posInt(r.assetId ?? r.AssetId ?? r.id) === w.targetId) ?? (assets.length === 1 ? all[0] : undefined), sold = item(w);
    return row ? { status: row.status ?? null, name: row.name ?? null, ...(sold.ok === false ? {} : { price: (sold as Obj).price ?? null, priceStatus: (sold as Obj).priceStatus ?? null }) } : gone("asset");
  });
}
const failed = (x: Obj | Failure): x is Failure => x.ok === false;

export const watch: Tools[string] = {
  list: async () => ({ watches: await saved() }),
  async add(p, f) {
    check(onlyOne(p, "id", "assetId"));
    const kind = p.kind as Kind, targetId = kind === "item" ? posInt(p.id) : kind === "asset" ? posInt(p.assetId) ?? posInt(p.id) : null;
    if (!["item", "asset", "trades"].includes(kind) || (kind !== "trades" && !targetId)) wrong("kind item needs itemType + id; kind asset needs assetId; kind trades needs nothing.");
    const w: Target = { kind, ...(kind === "item" ? { itemType: p.itemType === "Bundle" ? "Bundle" : "Asset" } : {}), ...(targetId ? { targetId } : {}) };
    const twin = (all: Watch[]) => all.find((x) => x.kind === w.kind && x.targetId === w.targetId && x.itemType === w.itemType), full = `At most ${MAX} watches: remove one first.`;
    const all = await saved(), dup = twin(all);
    if (dup) return { watch: dup, note: "Already watched." };
    if (all.length >= MAX) wrong(full);
    const [last] = await look([w], f); if (failed(last!)) return last;
    const made: Watch = { ...w, id: crypto.randomUUID().slice(0, 8), at: Date.now(), last: last! };
    if (p.dryRun === true) return { dryRun: true, wouldAdd: made };
    await change((now) => twin(now) ? now : now.length >= MAX ? wrong(full) : [...now, made]);
    return { watch: made };
  },
  async remove(p) {
    const w = (await saved()).find((x) => x.id === p.watchId) ?? wrong("No watch with that watchId (see list).");
    if (p.dryRun === true) return { dryRun: true, wouldRemove: w };
    await change((now) => now.filter((x) => x.id !== w.id));
    return { removed: w };
  },
  async check(p, f) {
    const all = await saved(), now = await look(all, f), changed: Obj[] = [], errors: Obj[] = [], fresh = new Map<string, Obj>(), dryRun = p.dryRun === true;
    for (const [i, w] of all.entries()) {
      const got = now[i]!; if (failed(got)) { errors.push({ watchId: w.id, code: got.code, error: got.error }); continue; }
      // an asset the catalog left out comes without its price: the one we knew stays, and one we never knew is no change
      const asset = w.kind === "asset", n = asset ? { ...w.last, ...got } : got;
      const changes = Object.fromEntries([...new Set([...Object.keys(w.last), ...Object.keys(asset ? {} : n)])].filter((k) => JSON.stringify(w.last[k]) !== JSON.stringify(n[k])).map((k) => [k, { from: w.last[k] ?? null, to: n[k] ?? null }]));
      if (Object.keys(changes).length) changed.push({ watchId: w.id, kind: w.kind, ...(w.targetId ? { targetId: w.targetId } : {}), changes });
      fresh.set(w.id, n);
    }
    // a dry run leaves the baseline, so the next real check still tells the change
    if (!dryRun && fresh.size) await change((list) => list.map((x) => fresh.has(x.id) ? { ...x, last: fresh.get(x.id)! } : x));
    return ok({ ...(dryRun ? { dryRun: true } : {}), checked: all.length, changed, ...(errors.length ? { errors } : {}) });
  },
};
