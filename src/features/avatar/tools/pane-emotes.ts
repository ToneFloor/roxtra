// Your eight emote slots. All eight go in one request, so the draft is made on what Roblox has now, and refused when that changed.
import { h } from "../../../core";
import { button, iconButton } from "../../../ui";
import { emptyState, skeleton } from "../../../ui/flow.shared";
import { iClose } from "../../../ui/icons";
import { list } from "../../../ui/list.shared";
import { confirm } from "../../../ui/window.shared";
import { send } from "../api/avatar.shared";
import { describeEmoteChanges, diffEmotes, EMOTE_SLOTS, emoteStep, readEmotes, setEmoteSlot, type Emote, type EmoteSlots } from "../look/emotes";
import { AVATAR_URL } from "../look/steps";
import { catalogUrl } from "../look/text";
import { read, type Life } from "../net";
import { failed, picture } from "../view.shared";
import { moreEmotes, type Emotes } from "./ownedPage";
import type { Pane } from "./panel";

const slotsNow = (life: Life): Promise<EmoteSlots> => read(life, AVATAR_URL, { parse: readEmotes, fresh: true, private: true, retry: false, hidden: true });

export const pane: Pane = (ctx, d) => {
  const kept = d.keep("emotes", () => ({ saved: null as EmoteSlots | null, draft: null as EmoteSlots | null })), owned = d.keep<Emotes>("owned-emotes", () => ({ rows: [], next: "" }));
  const grid = h("div", { class: "slots", role: "group", "aria-label": "Emote slots" }), note = h("p", { class: "small muted", role: "status" }), foot = h("div");
  const go = button({ label: "Review and save", kind: "primary", disabled: true, onPress: () => { void save(); } }), reset = button({ label: "Undo changes", kind: "quiet", disabled: true, onPress: () => { kept.draft = kept.saved; draw(); } });
  let at = 1;
  const rows = list<Emote>({ label: "Your emotes", items: [], key: (e) => String(e.assetId), rowHeight: 64, signal: ctx.signal, row: (e) => {
    const slot = (kept.draft?.findIndex((s) => s?.assetId === e.assetId) ?? -1) + 1;
    return h("div", { class: "entry", "data-emote": e.assetId }, picture(ctx, "assets", e.assetId), h("span", { class: "what", title: e.name }, h("a", { href: catalogUrl(e.assetId), target: "_blank", rel: "noopener" }, e.name), h("span", { class: "small muted" }, slot ? `In slot ${slot}` : "Not in a slot")),
      button({ label: `Put in slot ${at}`, size: "s", disabled: !kept.draft || slot === at, onPress: () => put(e) }).el);
  } });
  const put = (e: Emote) => {
    if (!kept.draft) return;
    kept.draft = setEmoteSlot(kept.draft, at, e);
    const free = kept.draft.findIndex((s) => !s);
    if (free >= 0) at = free + 1;
    draw();
  };
  function draw(): void {
    const { saved, draft } = kept;
    if (!saved || !draft) return;
    grid.replaceChildren(...draft.map((e, i) => h("div", { class: "slot", "data-slot": i + 1 }, e ? picture(ctx, "assets", e.assetId) : h("div", { class: "pic" }),
      button({ label: `${i + 1}. ${e?.name ?? "Empty"}`, size: "s", wide: true, pressed: at === i + 1, onPress: () => { at = i + 1; draw(); } }).el,
      e ? iconButton({ icon: iClose, label: `Empty slot ${i + 1}`, kind: "quiet", size: "s", onPress: () => { if (kept.draft) kept.draft = setEmoteSlot(kept.draft, i + 1, null); at = i + 1; draw(); } }).el : null)));
    const ch = diffEmotes(saved, draft);
    note.textContent = ch.length ? describeEmoteChanges(ch).join(" · ") : `Pick one of the ${EMOTE_SLOTS} slots, then an emote.`;
    go.set({ disabled: !ch.length }); reset.set({ disabled: !ch.length });
    rows.items(owned.rows); rows.refresh();
  }
  async function load(): Promise<void> {
    grid.replaceChildren(skeleton("box", { height: 160 }));
    try { const s = await slotsNow(ctx); kept.saved = s; kept.draft = s; const free = s.findIndex((x) => !x); at = free >= 0 ? free + 1 : 1; draw(); }
    catch (e) { if (!ctx.signal.aborted) grid.replaceChildren(failed("Couldn't load your emote slots.", e, () => { void load(); })); }
  }
  async function more(): Promise<void> {
    foot.replaceChildren(skeleton("text", { count: 3 }));
    try {
      await moreEmotes(ctx, owned);
      foot.replaceChildren(...(owned.next ? [button({ label: "Load more", onPress: () => { void more(); } }).el] : owned.rows.length ? [] : [emptyState({ title: "No emotes yet", text: "Emotes you own show up here." })]));
      rows.items(owned.rows);
    } catch (e) { if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load your emotes.", e, () => { void more(); })); }
  }
  async function save(): Promise<void> {
    const { saved, draft } = kept;
    if (!saved || !draft) return;
    const lines = describeEmoteChanges(diffEmotes(saved, draft)), names = (id: number) => draft.find((s) => s?.assetId === id)?.name ?? `#${id}`;
    if (!await confirm({ title: "Change your emote slots?", confirm: "Change them", body: h("ul", null, lines.map((l) => h("li", null, l))) })) return;
    go.set({ busy: true });
    const r = await send(ctx, d.uid, async () => diffEmotes(saved, await slotsNow(ctx)).length ? { error: "Your emote slots changed somewhere else, so nothing was saved. Press Undo changes to see them." } : emoteStep(draft), names).finally(() => go.set({ busy: false }));
    d.say(r.state === "done" ? "Your emote slots are saved." : r.why, r.state === "done" ? "good" : "bad");
    if (r.state === "done") kept.saved = draft;
    if (r.state === "unknown") { await load(); return; }
    if (r.state === "refused") await slotsNow(ctx).then((s) => { kept.saved = s; }, () => {});
    draw();
  }
  if (kept.saved) draw(); else void load();
  if (owned.next === "") void more(); else { rows.items(owned.rows); if (owned.next) foot.replaceChildren(button({ label: "Load more", onPress: () => { void more(); } }).el); }
  return h("div", { class: "stack" }, grid, h("div", { class: "row" }, note, reset.el, go.el), h("h3", null, "Your emotes"), rows.el, foot);
};
