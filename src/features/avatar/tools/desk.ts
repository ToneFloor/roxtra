// What the panes of the ROXTRA tab share: what you wear, Roblox's rules, and the plan you are putting together. Nothing here writes.
import { h, type Ctx } from "../../../core";
import { button } from "../../../ui";
import { skeleton } from "../../../ui/flow.shared";
import { applyOrders, buildPlan, capsFrom, getRules, onWorn, wornNow, type Caps, type Look, type Plan, type Rules, type WAsset } from "../api/avatar.shared";
import { getOutfit, outfitPage, type OutfitRef } from "../api/avatar.shared";
import { onTouched } from "../classic/page.shared";
import type { Report } from "../classic/advancedPanel.shared";
import type { OwnedItem } from "../look/owned";
import type { Life } from "../net";
import { failed } from "../view.shared";

/** The plan, by item id: what goes on, what comes off, and numbers in the layer order. */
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
  /** The worn list with the draft on it, or with an older one. */
  plan(l: Look, of?: Draft): Plan;
  /** Reads what is worn. Rejects when it can't be read; then `look` keeps the last good one. */
  load(): Promise<void>;
  /** Now, and after every change of look or draft, until `life` ends. */
  watch(life: Life, run: () => void): void;
  changed(): void;
  addToDraft(i: OwnedItem): void;
  /** All of it, or only what was in `sent`: what was put in since then stays. */
  clear(sent?: Draft): void;
  /** The viewer's outfits. `more` adds the next page. */
  readonly outfits: { rows: OutfitRef[]; next: string | null; load(more?: boolean): Promise<void>; name(id: number): string };
  getOutfit: typeof getOutfit;
  /** A draft that stays while you look at another pane. */
  keep<T>(key: string, make: () => T): T;
};
export const asItem = (i: OwnedItem): WAsset => ({ id: i.id, name: i.name, assetType: { id: i.typeId, name: i.typeName } });
const RECENT_MAX = 10; // about two lines of chips

/** What stands below a list of your outfits: that it loads, why it did not come, or "Load more". `draw`: there are more, or none came (then `next` is still ""). */
export function outfitsFoot(ctx: Ctx, own: Desk["outfits"], draw: () => void, label = "Load more"): { el: HTMLElement; load(): Promise<void> } {
  let wrong: HTMLElement | null = null, busy = false;
  const el = h("div"), more = button({ label, onPress: () => load(true) });
  const show = () => el.replaceChildren(...(wrong ? [wrong] : busy && !own.rows.length ? [skeleton("text", { count: 4 })] : own.next ? [more.el] : []));
  async function load(next = false): Promise<void> {
    if (busy) return;
    busy = true; wrong = null; more.set({ busy }); show();
    await own.load(next).catch((e: unknown) => { wrong = failed("Couldn't load your outfits.", e, () => { void load(next); }); });
    busy = false; more.set({ busy });
    if (!ctx.signal.aborted) { show(); draw(); }
  }
  if (own.rows.length) show(); else void load();
  return { el, load };
}

export function makeDesk(ctx: Ctx, uid: number, say: Report): Desk {
  const runs = new Set<() => void>();
  const draft: Draft = { add: new Map(), remove: new Set(), orders: new Map() };
  const changed = () => { for (const r of [...runs]) r(); };
  const kept = new Map<string, unknown>(), rules = () => getRules(ctx).then((r) => { desk.rules = r; });
  let turn = 0, reads = 0, late: Promise<void> | null = null;
  const desk: Desk = {
    keep<T>(key: string, make: () => T): T { if (!kept.has(key)) kept.set(key, make()); return kept.get(key) as T; },
    ctx, uid, say, look: null, rules: null, draft, items: [], recent: [], changed, getOutfit,
    caps: () => capsFrom(ctx.get("avatar.accessoryCap")),
    plan(l, of = draft) { const p = buildPlan(l.assets, [...of.add.values()], of.remove, desk.rules, desk.caps()); return { ...p, assets: applyOrders(p.assets, of.orders) }; },
    async load() { const mine = ++reads, [l] = await Promise.all([wornNow(ctx), rules().catch(() => { late ??= ctx.again(() => rules().then(changed)); })]); if (mine === reads) { desk.look = l; changed(); } }, // two at once: the newer one counts
    watch(life, run) { if (life.signal.aborted) return; runs.add(run); life.signal.addEventListener("abort", () => runs.delete(run), { once: true }); run(); },
    addToDraft(i) {
      draft.remove.delete(i.id);
      if (!desk.look?.assets.some((a) => a.id === i.id)) draft.add.set(i.id, asItem(i));
      desk.recent.splice(0, Infinity, ...[i, ...desk.recent.filter((x) => x.id !== i.id)].slice(0, RECENT_MAX));
      changed();
    },
    clear(sent = draft) {
      const same = [...sent.orders].join() === [...draft.orders].join();
      for (const id of sent.add.keys()) draft.add.delete(id);
      for (const id of sent.remove) draft.remove.delete(id);
      if (same) draft.orders.clear();
      changed();
    },
    outfits: {
      rows: [], next: "",
      name: (id) => desk.outfits.rows.find((o) => o.id === id)?.name ?? `Outfit ${id}`,
      async load(more = false) {
        const o = desk.outfits, from = more ? o.next : "";
        if (from === null) return;
        const p = await outfitPage(ctx, uid, from), old = more ? o.rows : []; // read anew: the old list stays until the answer is there
        o.rows = [...old, ...p.data.filter((x) => !old.some((y) => y.id === x.id))];
        o.next = p.next || null;
      },
    },
  };
  onWorn(ctx, (l) => { desk.look = l; changed(); });
  ctx.watch(["avatar.accessoryCap"], changed);
  onTouched(ctx, () => { if (!desk.look) return; const mine = ++turn; void ctx.again(async () => { if (mine === turn) await desk.load(); }); }); // only the newest one goes on asking
  return desk;
}
