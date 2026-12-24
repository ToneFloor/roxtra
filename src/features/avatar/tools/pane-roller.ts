// The outfit roller: a random look from the items loaded in "Owned items". Lock what you like, roll the rest again. Nothing is worn before the yes.
import { h } from "../../../core";
import { many } from "../../../core/format";
import { button, iconButton } from "../../../ui";
import { emptyState } from "../../../ui/flow.shared";
import { iDice, iLock } from "../../../ui/icons";
import type { Edit, WAsset } from "../api/avatar.shared";
import { askAndWear, toneOf, type Answer } from "../ask.shared";
import { redraw } from "../classic/page.shared";
import { applyRoll, rollSlots, type RollSlot } from "../look/owned";
import { picture } from "../view.shared";
import { asItem } from "./desk";
import type { Pane } from "./panel";
import { preview } from "./preview";

type Pick = { item: WAsset; held: boolean };

export const pane: Pane = (ctx, d) => {
  if (!d.items.length) {
    const hint = emptyState({ title: "No items to pick from", text: "The roller mixes things you own. Open Owned items and load a few kinds first.", icon: iDice });
    hint.dataset["rx"] = "roller-empty";
    return hint;
  }
  const picks = d.keep("roller", () => new Map<number, Pick>()); // by kind
  const slots: RollSlot[] = [...new Set(d.items.map((i) => i.typeId))].map((typeId) => { const own = d.items.filter((i) => i.typeId === typeId); return { typeId, typeName: own[0]!.typeName, pool: own.map(asItem) }; });
  const shown = () => [...picks.values()].map((p) => p.item);
  /** `items` on what is worn. One that is worn already stays as you adjusted it. */
  const put = (worn: readonly WAsset[], items: readonly WAsset[]) => applyRoll(worn, slots.filter((s) => items.some((i) => i.assetType.id === s.typeId)), items.map((i) => worn.find((a) => a.id === i.id) ?? i));

  /** A new item for each of `which`. The other picks are locked for this roll, so none of them comes twice. */
  function roll(which: readonly RollSlot[]): void {
    const stay = new Map([...picks].flatMap(([kind, p]) => (which.some((s) => s.typeId === kind) ? [] : [[kind, p.item] as const])));
    for (const item of rollSlots([...slots.filter((s) => stay.has(s.typeId)), ...which], stay)) picks.set(item.assetType.id, { held: false, ...picks.get(item.assetType.id), item });
    draw();
  }
  /** The kind without the item it shows now, unless that is its only one. */
  function others(s: RollSlot): RollSlot {
    const pool = s.pool.filter((a) => a.id !== picks.get(s.typeId)?.item.id);
    return pool.length ? { ...s, pool } : s;
  }
  async function wear(): Promise<void> {
    const items = shown(), edit: Edit = (cur) => ({ ...cur, assets: put(cur.assets, items) }); // as shown now: a roll while the question is open changes nothing in it
    let answer: Answer;
    go.set({ busy: true });
    try {
      answer = await askAndWear(ctx, { title: "Put these items on?", note: "Only the kinds you rolled change. The rest stays on.", confirm: `Wear ${many(items.length, "rolled item")}`, edit });
    } finally { go.set({ busy: false }); }
    if (answer.state === "done") redraw();
    if (answer.text) d.say(answer.text, toneOf(answer));
  }

  const rows = slots.map((s) => {
    const name = h("span", null, "Nothing picked yet");
    const lock = iconButton({ icon: iLock, label: `Keep this: ${s.typeName}`, size: "s", pressed: false, onPress: () => { const p = picks.get(s.typeId); if (p) p.held = !p.held; draw(); } });
    const again = iconButton({ icon: iDice, label: `Roll only this: ${s.typeName}`, size: "s", onPress: () => roll([others(s)]) });
    lock.el.dataset["act"] = "lock"; again.el.dataset["act"] = "roll";
    let pic: HTMLElement = h("span", { class: "pic" }), drawn = 0;
    const el = h("div", { class: "entry", "data-slot": s.typeId }, pic, h("span", { class: "what" }, name, h("span", { class: "small muted" }, `${s.typeName} · ${many(s.pool.length, "item")} to choose from`)), again.el);
    return { el, draw() { // only what changed: the focus and the loaded pictures stay
      const p = picks.get(s.typeId), held = !!p?.held;
      if (p && p.item.id !== drawn) {
        const { id, name: title } = p.item, next = picture(ctx, "assets", id);
        pic.replaceWith(next); pic = next; drawn = id;
        name.textContent = name.title = title; el.dataset["won"] = String(id);
        if (!lock.el.parentNode) again.el.before(lock.el);
      }
      lock.set({ pressed: held }); again.set({ disabled: held });
    } };
  });
  const ALL = "Roll everything", model = preview(ctx);
  const all = button({ label: ALL, icon: iDice, onPress: () => roll(slots.filter((s) => !picks.get(s.typeId)?.held)) });
  const go = button({ label: "Review and wear", kind: "primary", onPress: wear });
  all.el.dataset["act"] = "roll-all"; go.el.dataset["act"] = "wear";
  function draw(): void {
    const items = shown(), some = items.length > 0;
    rows.forEach((r) => r.draw());
    go.set({ disabled: !some }); all.set({ label: some ? "Roll again" : ALL });
    if (model && d.look) model.show(some ? { ...d.look, assets: put(d.look.assets, items) } : d.look);
  }
  d.watch(ctx, draw);
  const list = h("div", { class: "stack" }, h("div", { class: "row" }, all.el, go.el), h("div", null, rows.map((r) => r.el)));
  return model ? h("div", { class: "cols" }, model.el, list) : list;
};
