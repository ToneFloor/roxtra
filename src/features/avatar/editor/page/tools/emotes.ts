// Your eight emote slots. Pick a slot, press an emote: it is written at once, and the slot shows it only after Roblox said yes.
import { h } from "../../../../../core";
import { button, iconButton } from "../../../../../ui";
import { emptyState, skeleton } from "../../../../../ui/flow.shared";
import { textField } from "../../../../../ui/forms.shared";
import { iClose } from "../../../../../ui/icons";
import { item as itemRow, text } from "../../../../../core/lookups";
import { send } from "../../../api/avatar.shared";
import { diffEmotes, emoteStep, emptyEmoteSlots, EMOTE_ASSET_TYPE, readEmotes, setEmoteSlot, type Emote, type EmoteSlots } from "../../../look/emotes";
import { parseRefs } from "../../../look/refs";
import { AVATAR_URL } from "../../../look/steps";
import { read, type Life } from "../../../net";
import { moreEmotes, type Emotes } from "../../../tools/ownedPage";
import { failed, picture } from "../../../view.shared";
import type { Screen } from "../app";
import { cardEl, mark } from "../cards";
import { COVERED, sawIt, watchBar } from "../visible";

const slotsNow = (life: Life): Promise<EmoteSlots> => read(life, AVATAR_URL, { parse: readEmotes, fresh: true, private: true, retry: false });
export const screen: Screen = (e, ctx) => {
  const slots = watchBar(h("div", { class: "slots", role: "group", "aria-label": "Emote slots" }, skeleton("box", { height: 90 })), ctx.signal), note = h("p", { class: "small muted", role: "status" }, "Pick a slot, then an emote. It is saved at once."), grid = h("div", { class: "items" }), foot = h("div");
  const owned: Emotes = { rows: [], next: "" }, cards = new Map<number, HTMLElement>();
  let have: EmoteSlots | null = null, at = 1, busy = false;
  const cells = emptyEmoteSlots().map(() => h("div", { style: { position: "relative" } })), picks: HTMLElement[] = [], drawn: string[] = [];
  const draw = () => {
    if (!have) return;
    if (cells[0]!.parentElement !== slots) slots.replaceChildren(...cells);
    have.forEach((x, i) => {
      const key = `${x?.assetId} ${x?.name}`, had = cells[i]!.matches(":focus-within");
      if (drawn[i] === key) return picks[i]!.setAttribute("aria-pressed", String(at === i + 1)); // the slot that was pressed keeps the focus
      drawn[i] = key;
      const pick = picks[i] = h("button", { type: "button", class: "slot", "aria-pressed": String(at === i + 1), "aria-label": `Slot ${i + 1}: ${x?.name ?? "empty"}`, title: x?.name ?? "Empty" }, x ? picture(ctx, "assets", x.assetId) : h("span", { class: "pic" }), h("span", { class: "small" }, String(i + 1)));
      pick.addEventListener("click", (ev) => { if (!ev.isTrusted) return; at = i + 1; if (x) e.stage.act({ emote: x.assetId }, e.store.look.type); draw(); });
      cells[i]!.replaceChildren(pick, ...(x ? [h("span", { class: "more", style: { position: "absolute", top: "2px", right: "2px" } }, iconButton({ icon: iClose, label: `Empty slot ${i + 1}`, kind: "quiet", size: "s", onPress: () => { at = i + 1; void put(null); } }).el)] : []));
      if (had) pick.focus();
    });
    for (const [id, c] of cards) mark(c, have.some((s) => s?.assetId === id));
  };
  /** `slot`: the one that was picked when the user asked for it. */
  async function put(x: Emote | null, slot = at): Promise<void> {
    if (!have) return;
    if (busy) { note.textContent = "One moment: the last one is still being saved. Then try again."; return; }
    busy = true;
    const before = have;
    try {
      if (!await sawIt(slots)) { note.textContent = COVERED; return; }
      note.textContent = "Saving…";
      let other: EmoteSlots | null = null;
      const r = await send(ctx, e.me, async () => { const now = await slotsNow(ctx); if (diffEmotes(before, now).length) { other = now; return { error: "Your slots were changed somewhere else, so nothing was sent. They are up to date now: press again." }; } return emoteStep(setEmoteSlot(now, slot, x)); }, (id) => x?.assetId === id ? x.name : `#${id}`);
      if (r.state !== "refused") e.host({ rxEditor: "saved" });
      if (r.state === "done") { have = setEmoteSlot(before, slot, x); const free = have.findIndex((s) => !s); if (x && at === slot && free >= 0) at = free + 1; note.textContent = x ? `${x.name} is in slot ${slot}.` : `Slot ${slot} is empty.`; }
      else { note.textContent = r.why; have = other ?? await slotsNow(ctx).catch(() => before); }
      draw();
    } catch (err) { note.textContent = err instanceof Error ? err.message : "Nothing was sent. Try again."; } finally { busy = false; }
  }
  const card = (x: Emote) => { const c = cardEl(e, { name: x.name, pic: picture(ctx, "assets", x.assetId), on: !!have?.some((s) => s?.assetId === x.assetId), press: () => { e.stage.act({ emote: x.assetId }, e.store.look.type); return put(x); } }); cards.set(x.assetId, c); return c; };
  const load = (): Promise<void> => slotsNow(ctx).then((s) => { have = s; const free = s.findIndex((x) => !x); at = free < 0 ? 1 : free + 1; draw(); }, (x: unknown) => { if (!ctx.signal.aborted) slots.replaceChildren(failed("Couldn't load your emote slots.", x, () => void load())); });
  const more = async (): Promise<void> => {
    foot.replaceChildren(skeleton("box", { height: 120 }));
    try {
      const n = owned.rows.length;
      await moreEmotes(ctx, owned);
      grid.append(...owned.rows.slice(n).map(card));
      foot.replaceChildren(...(owned.next ? [button({ label: "Load more", onPress: () => void more() }).el] : owned.rows.length ? [] : [emptyState({ title: "No emotes yet", text: "Emotes you own show up here." })]));
    } catch (x) { if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load your emotes.", x, () => void more())); }
  };
  const byLink = async (v: string) => {
    const slot = at; // another one may be picked while Roblox looks the link up
    const ref = parseRefs(v)[0], row = ref?.kind === "asset" ? await itemRow(ctx, `Asset:${ref.id}`).catch(() => undefined) : undefined;
    if (!ref || !row || row["assetType"] !== EMOTE_ASSET_TYPE) return link.set({ error: "That is not an emote." });
    link.set({ error: null, value: "" });
    e.stage.act({ emote: ref.id }, e.store.look.type);
    await put({ assetId: ref.id, name: text(row["name"]) ?? `#${ref.id}` }, slot);
  };
  const link = textField({ label: "Emote by link or ID", placeholder: "roblox.com/catalog/…", onSubmit: (v) => void byLink(v) });
  void load(); void more();
  ctx.undo(() => e.stage.act({ move: "idle" }, e.store.look.type));
  return h("div", { class: "form", style: { maxWidth: "none" } }, h("div", { style: { position: "sticky", top: "calc(-1 * var(--rx-s3))", zIndex: "2", background: "var(--rx-surface-1)", paddingBlock: "var(--rx-s2)" } }, slots, note), grid, foot, link.el);
};
