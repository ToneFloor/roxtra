// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js (outfit roller).
// A random look from the items you loaded. Lock what you like, roll the rest again.
import { h } from "../../../core";
import { button } from "../../../ui";
import { emptyState } from "../../../ui/flow.shared";
import { iDice, iLock } from "../../../ui/icons";
import type { WAsset } from "../api/avatar.shared";
import { askAndWear } from "../ask.shared";
import { redraw } from "../classic/page.shared";
import { applyRoll, rollSlots, type RollSlot } from "../look/owned";
import { picture } from "../view.shared";
import { asItem } from "./desk";
import type { Pane } from "./panel";
import { preview } from "./preview";

export const pane: Pane = (ctx, d) => {
  const { won, locked } = d.keep("roller", () => ({ won: new Map<number, WAsset>(), locked: new Set<number>() }));
  const by = new Map<number, RollSlot>();
  for (const i of d.items) { const s = by.get(i.typeId) ?? { typeId: i.typeId, typeName: i.typeName, pool: [] }; by.set(i.typeId, s); s.pool.push(asItem(i)); }
  const slots = [...by.values()];
  if (!slots.length) return emptyState({ title: "Nothing to roll yet", text: "Load some kinds of items in Owned items first." });

  const view = preview(ctx), grid = h("div", { class: "rolls" });
  const roll = button({ label: "Roll", icon: iDice, onPress: () => { const w = rollSlots(slots, new Map([...won].filter(([t]) => locked.has(t)))); won.clear(); for (const a of w) won.set(a.assetType.id, a); draw(); } });
  const go = button({ label: "Wear this look", kind: "primary", onPress: () => { void wear(); } });
  const mine = () => slots.filter((s) => won.has(s.typeId)), list = () => [...won.values()];
  const one = (s: RollSlot) => { const keep = new Map([...won].filter(([t]) => t !== s.typeId)), now = won.get(s.typeId), rest = s.pool.length > 1 ? s.pool.filter((a) => a.id !== now?.id) : s.pool, a = rollSlots([{ ...s, pool: rest }, ...slots.filter((x) => keep.has(x.typeId))], keep).find((x) => x.assetType.id === s.typeId); if (a) won.set(s.typeId, a); draw(); };

  function draw(): void {
    grid.replaceChildren(...slots.map((s) => {
      const w = won.get(s.typeId), on = locked.has(s.typeId);
      return h("div", { class: "entry", "data-slot": s.typeId }, w ? picture(ctx, "assets", w.id) : h("div", { class: "pic" }), h("span", { class: "what" }, h("span", null, w?.name ?? "Not rolled yet"), h("span", { class: "small muted" }, `${s.typeName} · ${s.pool.length} to choose from`)),
        w ? button({ label: on ? "Locked" : "Lock", icon: on ? iLock : null, pressed: on, kind: "quiet", size: "s", onPress: () => { if (on) locked.delete(s.typeId); else locked.add(s.typeId); draw(); } }).el : null,
        button({ label: "Roll this", size: "s", disabled: on, onPress: () => one(s) }).el);
    }));
    roll.set({ label: won.size ? "Roll again" : "Roll" }); go.set({ disabled: !won.size });
    if (d.look) view?.show({ ...d.look, assets: applyRoll(d.look.assets, mine(), list()) });
  }
  async function wear(): Promise<void> {
    const types = mine(), items = list();
    go.set({ busy: true });
    const r = await askAndWear(ctx, { title: "Wear this look?", confirm: "Wear it", edit: (cur) => ({ ...cur, assets: applyRoll(cur.assets, types, items.map((a) => cur.assets.find((x) => x.id === a.id) ?? a)) }) }).finally(() => go.set({ busy: false }));
    if (r.state === "cancelled") return;
    if (r.state === "done") redraw();
    d.say(r.text, r.state === "done" ? "good" : "bad");
  }
  d.watch(ctx, draw);
  return h("div", { class: "cols" }, view?.el ?? null, h("div", { class: "stack" }, h("div", { class: "row" }, roll.el, go.el), grid));
};
