// The list behind the lock on a game tile. The same servers, pins and hidden ones as the Private servers block on the game's page.
import { h, type Ctx } from "../../../core";
import { viewer } from "../../../core/net";
import { button, mask, tip, use } from "../../../ui";
import { openPopover } from "../../../ui/float.shared";
import { emptyState, failed, skeleton, swap } from "../../../ui/flow.shared";
import { readSaved, SAVED } from "../game/store.shared";
import { serversOf } from "../private/lists";
import { arrangePrivate, openPrivate } from "../private/saved";
import { join, shownThumb } from "../public";

const CSS = `.rx-pv,.rx-pv ul{grid-template-columns:minmax(0,1fr)}.rx-pv{display:grid;gap:12px;width:280px;font:400 14px/20px var(--rx-font);color:var(--rx-text)}.rx-pv h3{margin:0;font:600 16px/22px var(--rx-font);color:var(--rx-text-strong);overflow-wrap:anywhere}
.rx-pv ul{display:grid;gap:4px;max-height:288px;margin:0;padding:0;overflow:auto;list-style:none}.rx-pv li{display:flex;align-items:center;gap:12px;min-height:44px}.rx-pv li>div{flex:1;min-width:0}
.rx-pv li>div>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rx-pv b{color:var(--rx-text-strong)}.rx-pv li>div>span,.rx-pv ul+p{font-size:12px;line-height:16px;color:var(--rx-text-muted)}.rx-pv ul+p{margin:8px 0 0}`;

/** Resolves when it is closed. */
export function privateMenu(ctx: Ctx, from: HTMLElement, title: string, place: () => Promise<number>, picture: HTMLImageElement | null): Promise<void> {
  if (ctx.signal.aborted) return Promise.resolve(); // this file came after the page was left
  use(CSS);
  const life = new AbortController(), box = h("div", null, skeleton("text", { count: 3, height: 32 })), pop = openPopover(from, { label: "Private servers", body: h("div", { class: "rx-pv" }, h("h3", null, title || "Private servers"), box) });
  ctx.signal.addEventListener("abort", pop.close, { signal: life.signal });
  void pop.closed.then(() => life.abort());
  const load = async () => {
    try {
      const placeId = await place(), me = viewer();
      if (!placeId || !me) throw new Error("Which game is not known");
      const [got, state] = await Promise.all([serversOf(life, placeId), readSaved(me, SAVED.private, openPrivate).catch(() => ({ pinned: [], hidden: [] }))]);
      if (got.error && !got.rows.length) throw got.error;
      const list = arrangePrivate(got.rows.filter((r) => r.accessCode), state).shown;
      await swap(box, list.length ? [h("ul", null, list.map((r) => h("li", { "data-pid": r.id }, mask(h("div", null, tip(h("b", null, r.name), "servers", r.name), h("span", { class: "num" }, [r.owner && (r.ownerId === me ? "by you" : `by ${r.owner}`), r.max ? `${r.playing} of ${r.max} players` : `${r.playing} playing`].filter(Boolean).join(" · "))), "servers"),
        button({ label: "Join", size: "s", onPress(e) {
          void join({ kind: "private", placeId, accessCode: r.accessCode! }, { press: e, notice: { kind: "server", title, thumb: shownThumb(picture) } });
          pop.close();
        } }).el))), !got.complete && h("p", null, "This list may be incomplete: Roblox did not send all of it.")] : emptyState({ title: "No private servers", text: got.complete ? "You can't join one in this game yet." : "Roblox did not send the whole list." }), { from: "fade" });
    } catch (e) {
      if (!life.signal.aborted) void swap(box, failed("Couldn't load the private servers.", e, () => void swap(box, skeleton("text", { count: 3, height: 32 })).then(load)), { from: "fade" });
    }
  };
  void load();
  return pop.closed;
}
