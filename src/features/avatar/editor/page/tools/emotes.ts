// Your eight emote slots. Pick a slot, press an emote: it is written at once, and the slot shows it only after Roblox said yes.
import { h } from "../../../../../core";
import { button } from "../../../../../ui";
import { emptyState, skeleton } from "../../../../../ui/flow.shared";
import { textField } from "../../../../../ui/forms.shared";
import { item as itemRow, text } from "../../../../../core/lookups";
import { send } from "../../../api/avatar.shared";
import { diffEmotes, emoteStep, emptyEmoteSlots, EMOTE_ASSET_TYPE, readEmotes, setEmoteSlot, type Emote, type EmoteSlots } from "../../../look/emotes";
import { inventoryUrl } from "../../../look/owned";
import { parseRefs } from "../../../look/refs";
import { AVATAR_URL } from "../../../look/steps";
import { read, sleep, type Life } from "../../../net";
import { moreEmotes, type Emotes } from "../../../tools/ownedPage";
import { failed, picture } from "../../../view.shared";
import type { Screen } from "../app";
import { cardEl, mark } from "../cards";
import { COVERED, sawIt, watchBar } from "../visible";

const slotsNow = (life: Life): Promise<EmoteSlots> => read(life, AVATAR_URL, { parse: readEmotes, fresh: true, private: true, retry: false, hidden: true });
const EARLY = "Your slots are not here yet. Try again in a moment.";
/** What was pressed is saved one after the other, because each time all eight slots are sent. It goes on when the panel is closed, and the next panel waits for it. */
let line: Promise<void> = Promise.resolve();
export const screen: Screen = (e, ctx) => {
  const slots = watchBar(h("div", { class: "slots", role: "group", "aria-label": "Emote slots" }, skeleton("box", { height: 90 })), ctx.signal), note = h("p", { class: "small muted", role: "status" }, "Pick a slot, then an emote. It is saved at once."), grid = h("div", { class: "items" }), foot = h("div");
  const owned: Emotes = { rows: [], next: "" }, cards = new Map<number, HTMLElement>(), empty = button({ label: "Empty slot 1", kind: "quiet", size: "s", disabled: true, onPress: () => { if (plan[at - 1]) void put(null); } }); // a second press on the same slot is nothing new. The promise is not handed back: until it is done, the kit's button would take no press for another slot
  /** `have`: what Roblox has. `plan`: and what was pressed since. `moved`: the slot that was picked by itself after a press. */
  let have: EmoteSlots | null = null, plan = emptyEmoteSlots(), at = 1, moved = 0, failures = 0;
  const cells = emptyEmoteSlots().map(() => h("div")), picks: HTMLElement[] = [], drawn: string[] = [];
  const draw = () => {
    if (!have) return;
    if (cells[0]!.parentElement !== slots) slots.replaceChildren(...cells);
    have.forEach((x, i) => {
      const key = `${x?.assetId} ${x?.name}`, had = cells[i]!.matches(":focus-within");
      if (drawn[i] === key) return picks[i]!.setAttribute("aria-pressed", String(at === i + 1)); // the slot that was pressed keeps the focus
      drawn[i] = key;
      const pick = picks[i] = h("button", { type: "button", class: "slot", "aria-pressed": String(at === i + 1), "aria-label": `Slot ${i + 1}: ${x?.name ?? "empty"}`, title: x?.name ?? "Empty" }, x ? picture(ctx, "assets", x.assetId) : h("span", { class: "pic" }), h("span", { class: "small" }, String(i + 1)));
      pick.addEventListener("click", (ev) => { if (!ev.isTrusted) return; at = i + 1; if (x) e.stage.act({ emote: x.assetId }, e.store.look.type); draw(); });
      cells[i]!.replaceChildren(pick);
      if (had) pick.focus();
    });
    for (const [id, c] of cards) mark(c, have.some((s) => s?.assetId === id));
    empty.set({ label: `Empty slot ${at}`, disabled: !have[at - 1] });
  };
  /** What came of a press. It is saved also when the panel is gone by then, so the user still hears it. */
  const tell = (text: string, kind: "good" | "bad" = "bad") => { note.textContent = text; if (ctx.signal.aborted) e.say(text, kind); };
  /** `slot`: the one that was picked when the user asked for it. */
  function put(x: Emote | null, slot = at): Promise<void> {
    if (!have) { tell(EARLY); return Promise.resolve(); }
    const seen = sawIt(slots), then = failures; // could it be seen: a question for now, not for when its turn comes
    plan = setEmoteSlot(plan, slot, x);
    const free = plan.findIndex((s) => !s);
    if (x && at === slot && free >= 0) at = moved = free + 1;
    draw();
    return line = line.then(async () => {
      if (then !== failures) return tell(`${note.textContent} ${x?.name ?? `Slot ${slot}`} was not saved either.`); // its slot was chosen for what did not work out
      if (await save(x, slot, seen)) return;
      failures++; plan = have!; if (at === moved) at = slot; draw();
    });
  }
  /** False: it is not saved, and the note says why. */
  async function save(x: Emote | null, slot: number, seen: Promise<boolean>): Promise<boolean> {
    const before = have!;
    try {
      if (!await seen) { tell(COVERED); return false; }
      note.textContent = "Saving…";
      let other: EmoteSlots | null = null;
      const r = await send(e.ctx, e.me, async () => {
        let now = await slotsNow(e.ctx);
        if (diffEmotes(before, now).length) { await sleep(e.ctx, 2000); now = await slotsNow(e.ctx); } // Roblox can be a moment behind itself
        if (diffEmotes(before, now).length) { other = now; return { error: "Your slots were changed somewhere else, so nothing was sent. They are up to date now: press again." }; }
        return emoteStep(setEmoteSlot(now, slot, x));
      }, (id) => x?.assetId === id ? x.name : `#${id}`);
      if (r.state !== "refused") e.host({ rxEditor: "saved" });
      if (r.state === "done") { have = setEmoteSlot(before, slot, x); draw(); tell(x ? `${x.name} is in slot ${slot}` : `Slot ${slot} is empty`, "good"); return true; }
      tell(r.why); have = other ?? await slotsNow(ctx).catch(() => before);
    } catch (err) { tell(err instanceof Error ? err.message : "Nothing was sent. Try again."); }
    return false;
  }
  const card = (x: Emote) => { const c = cardEl(e, { name: x.name, pic: picture(ctx, "assets", x.assetId), on: !!have?.some((s) => s?.assetId === x.assetId), press: () => { e.stage.act({ emote: x.assetId }, e.store.look.type); return put(x); } }); cards.set(x.assetId, c); return c; };
  const load = (): Promise<void> => line.then(() => slotsNow(ctx)).then((s) => { have = plan = s; const free = s.findIndex((x) => !x); at = free < 0 ? 1 : free + 1; draw(); }, (x: unknown) => { if (!ctx.signal.aborted) slots.replaceChildren(failed("Couldn't load your emote slots.", x, () => void load())); });
  const unseen = (l: Emotes) => l.rows.filter((x) => !cards.has(x.assetId)).map(card);
  const more = async (): Promise<void> => {
    foot.replaceChildren(skeleton("box", { height: 120 }));
    try {
      await moreEmotes(ctx, owned);
      grid.append(...unseen(owned));
      foot.replaceChildren(...(owned.next ? [button({ label: "Load more", onPress: () => void more() }).el] : owned.rows.length ? [] : [emptyState({ title: "No emotes yet", text: "Emotes you own show up here." })]));
    } catch (x) { if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load your emotes.", x, () => void more())); }
  };
  /** One may have been bought in another tab: the newest are on the first page. What failed is read at the next return. */
  const newer = async (): Promise<void> => {
    if (owned.next === "") return; // the first page is on its way, or its failure is shown
    const now: Emotes = { rows: [], next: "" };
    try { await read(ctx, inventoryUrl(EMOTE_ASSET_TYPE, null), { parse: (x) => x, private: true, maxAge: 0, retry: false }); await moreEmotes(ctx, now); } catch { return; } // asks Roblox whatever is kept; moreEmotes then finds that answer
    if (ctx.signal.aborted) return;
    const els = unseen(now);
    grid.prepend(...els);
    if (els.length && owned.next === null) foot.replaceChildren(); // "No emotes yet"
  };
  const byLink = async (v: string) => {
    if (!have) return link.set({ error: EARLY });
    const slot = at, ref = parseRefs(v)[0]; // another one may be picked while Roblox looks the link up
    let row: Awaited<ReturnType<typeof itemRow>> = null;
    try { if (ref?.kind === "asset") row = await itemRow(ctx, `Asset:${ref.id}`); }
    catch { return ctx.signal.aborted ? e.say("You left before that emote was found, so it was not saved", "bad") : link.set({ error: "That couldn't be looked up. Try again." }); }
    if (!ref || !row || row["assetType"] !== EMOTE_ASSET_TYPE) return link.set({ error: "That is not an emote" });
    link.set({ error: null, ...(link.input.value === v ? { value: "" } : {}) });
    e.stage.act({ emote: ref.id }, e.store.look.type);
    await put({ assetId: ref.id, name: text(row["name"]) ?? `#${ref.id}` }, slot);
  };
  const link = textField({ label: "Emote by link or ID", placeholder: "roblox.com/catalog/…", onSubmit: (v) => void byLink(v) });
  void load(); void more();
  ctx.back(65_000, () => void newer());
  ctx.undo(() => e.stage.act({ move: "idle" }, e.store.look.type));
  return h("div", { class: "form", style: { maxWidth: "none" } }, h("div", { style: { position: "sticky", top: "calc(-1 * var(--rx-s3))", zIndex: "2", background: "var(--rx-surface-1)", paddingBlock: "var(--rx-s2)" } }, slots, h("div", { class: "under" }, note, empty.el)), grid, foot, link.el);
};
