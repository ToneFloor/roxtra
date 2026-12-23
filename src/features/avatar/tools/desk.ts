// What the panes of the ROXTRA tab share: what you wear, Roblox's rules, and the plan you are putting together. Nothing here writes.
import type { Ctx } from "../../../core";
import { applyOrders, buildPlan, capsFrom, getRules, onWorn, wornNow, type Caps, type Look, type Plan, type Rules, type WAsset } from "../api/avatar.shared";
import { getOutfit, outfitPage, type OutfitRef } from "../api/avatar.shared";
import { onTouched } from "../classic/page.shared";
import type { Report } from "../classic/advancedPanel.shared";
import type { OwnedItem } from "../look/owned";
import type { Life } from "../net";

export type Draft = { add: Map<number, WAsset>; remove: Set<number>; orders: Map<number, number> };
export type Desk = {
  readonly ctx: Ctx;
  readonly uid: number;
  /** Says what happened, above the panes. */
  readonly say: Report;
  look: Look | null;
  rules: Rules | null;
  readonly draft: Draft;
  /** Owned items loaded this visit. The roller picks from these, so it never asks for more. */
  readonly items: OwnedItem[];
  readonly recent: OwnedItem[];
  caps(): Caps;
  /** The worn list with the draft on it. */
  plan(l: Look): Plan;
  /** Reads what is worn. Rejects when it can't be read; then `look` keeps the last good one. */
  load(): Promise<void>;
  /** Now, and after every change of look or draft, until `life` ends. */
  watch(life: Life, run: () => void): void;
  changed(): void;
  addToDraft(i: OwnedItem): void;
  clear(): void;
  /** The viewer's outfits. `more` adds the next page. */
  readonly outfits: { rows: OutfitRef[]; next: string | null; load(more?: boolean): Promise<void>; name(id: number): string };
  getOutfit: typeof getOutfit;
  /** A draft that stays while you look at another pane. */
  keep<T>(key: string, make: () => T): T;
};
export const asItem = (i: OwnedItem): WAsset => ({ id: i.id, name: i.name, assetType: { id: i.typeId, name: i.typeName } });

export function makeDesk(ctx: Ctx, uid: number, say: Report): Desk {
  const runs = new Set<() => void>(), draft: Draft = { add: new Map(), remove: new Set(), orders: new Map() };
  const changed = () => { for (const r of [...runs]) r(); };
  const kept = new Map<string, unknown>(), rules = () => getRules(ctx).then((r) => { desk.rules = r; });
  let turn = 0, reads = 0, late: Promise<void> | null = null;
  const desk: Desk = {
    keep<T>(key: string, make: () => T): T { if (!kept.has(key)) kept.set(key, make()); return kept.get(key) as T; },
    ctx, uid, say, look: null, rules: null, draft, items: [], recent: [], changed, getOutfit,
    caps: () => capsFrom(ctx.get("avatar.accessoryCap")),
    plan(l) { const p = buildPlan(l.assets, [...draft.add.values()], draft.remove, desk.rules, desk.caps()); return { ...p, assets: applyOrders(p.assets, draft.orders) }; },
    async load() { const mine = ++reads, [l] = await Promise.all([wornNow(ctx), rules().catch(() => { late ??= ctx.again(() => rules().then(changed)); })]); if (mine === reads) { desk.look = l; changed(); } }, // two at once: the newer one counts
    watch(life, run) { if (life.signal.aborted) return; runs.add(run); life.signal.addEventListener("abort", () => runs.delete(run), { once: true }); run(); },
    addToDraft(i) {
      draft.remove.delete(i.id);
      if (!desk.look?.assets.some((a) => a.id === i.id)) draft.add.set(i.id, asItem(i));
      const at = desk.recent.findIndex((x) => x.id === i.id);
      if (at >= 0) desk.recent.splice(at, 1);
      desk.recent.unshift(i); desk.recent.length = Math.min(desk.recent.length, 12);
      changed();
    },
    clear() { draft.add.clear(); draft.remove.clear(); draft.orders.clear(); changed(); },
    outfits: {
      rows: [], next: "",
      name: (id) => desk.outfits.rows.find((o) => o.id === id)?.name ?? `Outfit ${id}`,
      async load(more = false) {
        const o = desk.outfits;
        if (!more) { o.rows = []; o.next = ""; }
        if (o.next === null) return;
        const p = await outfitPage(ctx, uid, o.next);
        o.rows = [...o.rows, ...p.data.filter((x) => !o.rows.some((y) => y.id === x.id))];
        o.next = p.next || null;
      },
    },
  };
  onWorn(ctx, (l) => { desk.look = l; changed(); });
  onTouched(ctx, () => { if (!desk.look) return; const mine = ++turn; void ctx.again(async () => { if (mine === turn) await desk.load(); }); }); // only the newest one goes on asking
  return desk;
}
