// Pick a saved outfit and wear it. The wearing itself, with its question and its checks, is avatar's.
import { h, type Ctx } from "../../core";
import { thumb } from "../../core/lookups";
import { read } from "../../core/net";
import { button } from "../../ui";
import { card, emptyState, failed, skeleton, swap } from "../../ui/flow.shared";
import { list } from "../../ui/list.shared";
import { openDialog } from "../../ui/window.shared";
import { keepOutfitFor, offerLook, outfitLook } from "../avatar/public";
import { wore } from "./game.shared";
import { placeIdFromPath } from "./logic/places";
import { positiveId, rec, rows, str } from "./logic/read";
import { PIC, pic } from "./pic";

type Outfit = { id: number; name: string };
const parse = (raw: unknown) => ({ rows: rows(raw).flatMap((x): Outfit[] => { const r = rec(x), id = positiveId(r?.id); return id ? [{ id, name: str(r?.name).trim() || `Outfit ${id}` }] : []; }), next: str(rec(raw)?.paginationToken) });
const CSS = `p{margin-bottom:12px!important}.k-cd{height:100%;padding:8px}.k-cd b{display:block;margin-top:8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-align:center}.more{display:flex;justify-content:center;margin-top:12px}${PIC}`;

export function pickOutfit(ctx: Ctx, uid: number): void {
  const over = new AbortController(), life = { signal: AbortSignal.any([ctx.signal, over.signal]) }, box = h("div", null, skeleton("box", { height: 172 })), said = h("p", { class: "muted", role: "status" }, "Pick one. You see what changes before you wear it.");
  openDialog({ title: "Quick outfits", body: [said, box], css: CSS, signal: ctx.signal, onClose: () => over.abort() });
  let all: Outfit[] = [], next = "", busy = ""; // the outfit that is being put on
  const grid = list<Outfit>({ label: "Your outfits", items: [], key: (o) => String(o.id), rowHeight: 172, gap: 12, minWidth: 128, signal: life.signal,
    row: (o) => card({ label: `Wear ${o.name}`, onPress: () => void wear(o), body: [pic(thumb(life, "users/outfits", o.id)), h("b", { title: o.name }, o.name)] }) });
  const more = button({ label: "Load more", onPress: () => void load() }), foot = h("div", { class: "more" }, more.el);

  async function load(): Promise<void> {
    more.set({ busy: true });
    try {
      const q = new URLSearchParams({ outfitType: "1", page: "1", itemsPerPage: "50", isEditable: "true", ...(next ? { paginationToken: next } : {}) });
      const p = await read(life, `https://avatar.roblox.com/v2/avatar/users/${uid}/outfits?${q}`, { private: true, maxAge: 60_000, retry: false, parse }), first = !all.length;
      all = [...all, ...p.rows.filter((o) => !all.some((x) => x.id === o.id))];
      next = p.next === next ? "" : p.next;
      foot.hidden = !next;
      if (first) void swap(box, all.length ? h("div", null, grid.el, foot) : emptyState({ title: "No saved outfits yet", text: "Save one in the avatar editor first." }));
      grid.items(all);
    } catch (e) {
      if (life.signal.aborted) return;
      if (all.length) said.textContent = "The next outfits couldn't be loaded. Try again.";
      else void swap(box, failed("Couldn't load your outfits.", e, () => void load()));
    } finally { more.set({ busy: false }); }
  }
  async function wear(o: Outfit): Promise<void> {
    if (busy) { said.textContent = `Still busy with "${busy}"`; return; }
    busy = o.name; said.textContent = `Looking at "${o.name}"…`;
    try {
      const { look, name } = await outfitLook(life, o.id, true); // it may have been changed a minute ago
      const end = await offerLook(life, look, { title: `Wear "${name}"?` }), place = placeIdFromPath(ctx.page.path);
      const done = end.state === "done", text = done ? `You wear "${name}" now.` : end.text;
      said.textContent = text;
      if (life.signal.aborted && text) void import("../../ui/toast.shared").then((m) => m.toast({ text, kind: done || end.state === "cancelled" ? "info" : "bad" })); // the window was closed meanwhile
      if (done && place) { keepOutfitFor(place); wore(); }
    } catch { said.textContent = "This outfit couldn't be read, so nothing was changed. Try again."; }
    finally { busy = ""; }
  }
  void load();
}
