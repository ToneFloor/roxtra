// Outfits per game. This only saves your choice; the question comes when you press Play (timed/perGame.feature.ts).
import { h } from "../../../core";
import { button } from "../../../ui";
import { emptyState, skeleton } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { textField } from "../../../ui/forms.shared";
import { toast } from "../../../ui/toast.shared";
import { GAME_SLOTS, parsePlaceId, setGameOutfit, type GameEntry, type GameOutfits, type GameSlot } from "../look/games";
import { isObj, posInt } from "../look/types";
import { read } from "../net";
import { changeGames, readGames, watchGames } from "../timed/store.shared";
import { failed } from "../view.shared";
import type { Pane } from "./panel";

const LABEL: Record<GameSlot, string> = { default: "Any body type", R6: "If the game forces R6", R15: "If the game forces R15" };
export const pane: Pane = (ctx, d) => {
  const own = d.outfits, rows = h("div", null, skeleton("text", { count: 4 })), foot = h("div"), names = d.keep("game-names", () => new Map<number, string>()), asked = new Set<number>();
  let games: GameOutfits | null = null, fresh = 0;
  const bad = () => d.say("Couldn't save this. Try again.", "bad");
  const save = (change: (g: GameOutfits) => GameOutfits, done?: () => void) => { changeGames(d.uid, change).then((g) => { games = g; if (g[String(fresh)]) fresh = 0; draw(); done?.(); }, bad); };
  /** All three choices of a game at once. An empty `e` takes the game off the list. */
  const put = (id: number, e: GameEntry) => (g: GameOutfits) => GAME_SLOTS.reduce((m, s) => setGameOutfit(m, id, s, e[s]), g);

  function draw(): void {
    if (!games) return;
    const g = games, ids = [...(fresh && !g[String(fresh)] ? [fresh] : []), ...Object.keys(g).map(Number)];
    rows.replaceChildren(...(ids.length ? ids.map((id) => {
      const entry = g[String(id)] ?? {}, known = new Set(own.rows.map((o) => o.id));
      const pick = (slot: GameSlot) => { const cur = entry[slot]; return select({ label: LABEL[slot], value: cur ? String(cur) : "", choices: [{ value: "", label: "None" }, ...own.rows.map((o) => ({ value: String(o.id), label: o.name })), ...(cur && !known.has(cur) ? [{ value: String(cur), label: own.name(cur) }] : [])], onChange: (v) => save((x) => setGameOutfit(x, id, slot, Number(v) || undefined)) }).el; };
      return h("section", { class: "group", "data-game": id }, h("div", { class: "row" }, h("h3", null, h("a", { href: `https://www.roblox.com/games/${id}`, target: "_blank", rel: "noopener" }, names.get(id) ?? `Game ${id}`)),
        button({ label: "Remove", kind: "quiet", size: "s", onPress: () => { if (fresh === id) fresh = 0; save(put(id, {}), g[String(id)] && (() => toast({ text: `${names.get(id) ?? `Game ${id}`} removed`, action: { label: "Undo", onPress: () => save(put(id, entry)) } }))); } }).el), h("div", { class: "fields" }, GAME_SLOTS.map(pick)));
    }) : [emptyState({ title: "No games yet", text: "Add a game to give it an outfit." })]));
    foot.replaceChildren(...(own.next ? [button({ label: "Load more outfits", onPress: () => { void load(true); } }).el] : []));
    nameAll(ids);
  }
  function nameAll(ids: number[]): void {
    const ask = ids.filter((i) => !names.has(i) && !asked.has(i)).slice(0, 50);
    if (!ask.length) return;
    for (const i of ask) asked.add(i);
    void ctx.again(async () => {
      const got = await read(ctx, `https://games.roblox.com/v1/games/multiget-place-details?${ask.map((i) => `placeIds=${i}`).join("&")}`, { maxAge: 600_000, retry: false, parse: (raw) => (Array.isArray(raw) ? raw as unknown[] : []).flatMap((x) => { const id = isObj(x) ? posInt(x["placeId"]) : null; return isObj(x) && id && typeof x["name"] === "string" && x["name"] ? [[id, x["name"].slice(0, 200)] as const] : []; }) });
      for (const [i, n] of got) names.set(i, n);
      if (got.length) draw();
    });
  }
  async function load(more: boolean): Promise<void> {
    try { await own.load(more); draw(); } catch (e) { if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load your outfits.", e, () => { void load(more); })); }
  }
  const link = textField({ label: "Game link or place ID", maxLength: 300, onInput: () => link.set({ error: null }), onSubmit: () => add() });
  const add = () => {
    const id = parsePlaceId(link.input.value);
    if (!id) { link.set({ error: "That is not a Roblox game link or place ID." }); return; }
    if (games?.[String(id)]) { link.set({ error: "This game is already in the list." }); return; }
    fresh = id; link.set({ value: "" }); draw();
  };
  const open = () => { readGames(d.uid).then((g) => { games = g; draw(); }, () => { rows.replaceChildren(failed("Couldn't load your saved games.", null, () => { rows.replaceChildren(skeleton("text", { count: 4 })); open(); })); }); };
  watchGames(ctx, d.uid, (g) => { games = g; draw(); });
  open();
  if (own.next === "") void load(false);
  return h("div", { class: "stack" }, h("p", { class: "small muted" }, "When you press Play on one of these games, ROXTRA asks before it changes your avatar."), h("div", { class: "fields" }, link.el, h("div", null, button({ label: "Add game", onPress: add }).el)), rows, foot);
};
