// "Recent servers" in the server list: the ones of this game you joined through ROXTRA. Asks Roblox nothing: a server is known from the loaded lists or not at all.
import { h, type Ctx } from "../../../core";
import { ago } from "../../../core/format";
import { button, iconButton } from "../../../ui";
import { collapse, disclosure } from "../../../ui/flow.shared";
import { iClose } from "../../../ui/icons";
import { arrange, line } from "./card";
import { normalizeRecent, openRecent, recentRows, removeRecent, type RecentState } from "./recent.model";
import { changeSaved, readSaved, SAVED, watchSaved, type ServerStore } from "./store.shared";

/** Draws into `box`; returns the redraw. `tell`: a line for the user in the status text. `rejoin`: the button for a loaded server. */
export function recentPart(ctx: Ctx, store: ServerStore, uid: number, box: HTMLElement, rejoin: (id: string) => HTMLElement, tell: (text: string) => void): () => void {
  const { placeId } = store;
  let saved: RecentState = {}, told = false; // told: a change came in before the first read did
  const forget = (id?: string) => changeSaved(uid, SAVED.recent, openRecent, (now) => removeRecent(now, placeId, id)).catch(() => { if (!ctx.signal.aborted) tell("Couldn't change your recent servers."); });

  const list = h("ul", { id: "rx-recent", class: "lines", "aria-label": "Recent servers" });
  const clear = button({ label: "Clear", kind: "quiet", size: "s", async onPress() {
    let sure: boolean;
    try { sure = await (await import("./ask")).sureClear(ctx.signal); } catch { if (!ctx.signal.aborted) tell("Couldn't ask. Nothing was cleared."); return; }
    if (sure && !ctx.signal.aborted) void forget();
  } });
  clear.el.id = "rx-recent-clear"; clear.el.style.justifySelf = "start";
  const fold = disclosure({ label: "Recent servers", body: h("div", { class: "part" }, list, clear.el) }), title = fold.el.querySelector("button > span")!;
  box.append(fold.el);

  // a row stays as long as its server does, only its words and Rejoin change: focus and hover survive
  let drawn = new Map<string, HTMLElement>();
  function draw(): void {
    // all that are kept: the section is folded, and the setting promises the last 15
    const rows = ctx.get("servers.recent") ? recentRows(saved[placeId] ?? [], store.all) : [];
    if (rows.length) {
      drawn = new Map(rows.map(({ id, t, live }) => {
        const words = `Joined ${ago(t)}`, sub = live ? `${live.playing} of ${live.max} players` : "Not in the loaded servers";
        const el = drawn.get(id) ?? line({ id, title: words, sub, end: [iconButton({ icon: iClose, label: "Forget this server", size: "s", onPress: () => void forget(id) }).el] }), go = el.querySelector("a");
        el.querySelector("b")!.textContent = words; el.querySelector(".rx-count")!.textContent = sub;
        if (!live) go?.remove(); else if (!go) el.lastElementChild!.before(rejoin(id));
        return [id, el];
      }));
      arrange(list, [...drawn.values()]);
      title.textContent = `Recent servers (${rows.length})`;
    }
    if (box.hidden === rows.length > 0) void collapse(box, rows.length > 0);
  }

  ctx.undo(watchSaved(uid, SAVED.recent, (raw) => { told = true; saved = normalizeRecent(raw); draw(); }));
  readSaved(uid, SAVED.recent, normalizeRecent).then((s) => { if (!told && !ctx.signal.aborted) { saved = s; draw(); } }, () => { /* can't be read: shown as nothing */ });
  return draw;
}
