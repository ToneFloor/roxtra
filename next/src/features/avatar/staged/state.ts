// A draft on top of what you wear, for the staged editor and the full editor. Every press changes only the draft; Save is the one change. It
// makes the user's changes again on what is worn at that moment, so a hat added in another tab or in the app stays on.
import type { Edit, Outcome, Rules, WAsset } from "../api/avatar.shared";
import { History, rebase, sameLook, savePlan, stageToggle } from "../look/draft";
import { withRefine, type Refine } from "../look/refine";
import type { Look } from "../look/types";

export type Say = (text: string, tone?: "good" | "bad") => void;
/** Everything but the items. `background`: 0 is none, null is not known, and what is not known is never written. */
export type Rest = Pick<Look, "type" | "colors" | "scales"> & { background: number | null };
export type StageTools = {
  say: Say;
  /** The one writer. `background`: only when the user changed it. */
  change(edit: Edit, background?: number): Promise<Outcome>;
  /** Roblox has the new look. */
  saved(): void;
};
export type Stage = ReturnType<typeof makeStage>;
type Snap = { assets: WAsset[]; rest: Rest };
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const restOf = (l: Look, background: number | null): Rest => ({ type: l.type, colors: l.colors, scales: l.scales, background });
const KEYS = ["type", "colors", "scales", "background"] as const;

export function makeStage(first: Look, rules: Rules, t: StageTools, background: number | null = null) {
  let base = first, baseRest = restOf(first, background), draft: WAsset[] = first.assets, rest = baseRest, sel = 0, busy = false, before: Snap | null = null;
  const hist = new History<Snap>(), runs = new Set<() => void>();
  const changed = () => { if (sel && !draft.some((a) => a.id === sel)) sel = 0; for (const r of [...runs]) r(); };
  const wait = (): boolean => { if (busy) t.say("Your avatar is being saved. One moment."); return busy; };
  const dirty = () => !sameLook(draft, base.assets) || !same(rest, baseRest);
  const snap = (): Snap => ({ assets: draft, rest }), load = (s: Snap) => { draft = s.assets; rest = s.rest; changed(); };
  /** One finished change: items, body, or both as one undo step. */
  function put(assets: readonly WAsset[], more: Partial<Rest> = {}): void {
    const next = { ...rest, ...more };
    if (wait() || (same(assets, draft) && same(next, rest))) return;
    hist.record(snap()); draft = [...assets]; rest = next; changed();
  }
  /** What the user changed in `rest`, on top of `now`. */
  const mine = (now: Rest): Rest => Object.fromEntries(KEYS.map((k) => [k, same(rest[k], baseRest[k]) ? now[k] : rest[k]])) as Rest;
  /** Roblox has something else than we thought: the user's changes go on top of it. */
  function take(l: Look): void {
    const now = restOf(l, baseRest.background);
    if (busy || (sameLook(l.assets, base.assets) && same(now, baseRest))) return;
    const kept = dirty(), was = new Set(base.assets.map((a) => a.id)), added = draft.filter((a) => !was.has(a.id));
    draft = kept ? rebase(base.assets, draft, l.assets, rules) : l.assets;
    rest = mine(now); base = l; baseRest = now; before = null; hist.clear();
    const lost = added.filter((a) => !draft.some((x) => x.id === a.id));
    if (lost.length) t.say(`Your avatar changed on Roblox and there is no room for ${lost.map((a) => a.name).join(", ")} any more. Your other changes are kept.`, "bad");
    else if (kept) t.say("Your avatar changed on Roblox. Your unsaved changes are kept on top.");
    changed();
  }
  const edit: Edit = (cur) => {
    const next = savePlan(rebase(base.assets, draft, cur.assets, rules), rules), was = new Set(base.assets.map((a) => a.id)), lost = draft.filter((a) => !was.has(a.id) && !next.some((x) => x.id === a.id));
    const { background: _not, ...body } = mine(restOf(cur, baseRest.background));
    return lost.length ? { error: `Your avatar changed on Roblox and there is no room for ${lost.map((a) => a.name).join(", ")} any more. Nothing was saved.` } : { ...body, assets: next };
  };
  return {
    rules,
    get base() { return base; }, get draft() { return draft; }, get rest() { return rest; }, get sel() { return sel; }, get busy() { return busy; },
    get canUndo() { return !busy && hist.canUndo; }, get canRedo() { return !busy && hist.canRedo; },
    dirty, take, edit, put,
    commit: (next: readonly WAsset[]): void => put(next),
    watch(run: () => void): void { runs.add(run); run(); },
    select(id: number): void { sel = draft.some((a) => a.id === id) ? id : 0; changed(); },
    /** false: it does not fit, and the user was told. */
    toggle(item: WAsset): boolean {
      if (wait()) return false;
      const r = stageToggle(draft, item, rules);
      if ("error" in r) { t.say(`Not added. ${r.error}`, "bad"); return false; }
      put(r.assets);
      t.say(`${r.action === "add" ? "Added" : "Took off"} ${item.name}${r.replaced.length ? ` instead of ${r.replaced.map((x) => x.name).join(", ")}` : ""}. Not saved yet.`);
      return true;
    },
    // a slider or a handle: one undo step from the first move to the release
    begin(): void { if (!busy) before ??= snap(); },
    refine(id: number, r: Refine): void { if (busy) return; const w = withRefine(draft, id, r, rules); if ("assets" in w) { draft = w.assets; changed(); } },
    /** Body sliders and colours, while they move. */
    shape(more: Partial<Rest>): void { if (busy) return; rest = { ...rest, ...more }; changed(); },
    end(): void { const was = before; before = null; if (was && !same(was, snap())) hist.record(was); changed(); },
    undo(): void { const p = busy ? undefined : hist.undo(snap()); if (p) load(p); },
    redo(): void { const n = busy ? undefined : hist.redo(snap()); if (n) load(n); },
    discard(): void { if (busy || !dirty()) return; hist.clear(); load({ assets: base.assets, rest: baseRest }); t.say("Your changes are gone. This is what you wear."); },
    async save(): Promise<void> {
      if (busy || !dirty()) return;
      busy = true; changed(); t.say("Saving…");
      const back = same(rest.background, baseRest.background) || rest.background === null ? undefined : rest.background;
      const r = await (back === undefined ? t.change(edit) : t.change(edit, back)).catch((e: unknown): Outcome => ({ state: "refused", why: e instanceof Error ? e.message : "Nothing was sent. Try again." }));
      busy = false;
      const look = "look" in r ? r.look : null;
      if (r.state === "done") {
        if (look) { base = look; draft = look.assets; rest = restOf(look, rest.background); } else base = { type: rest.type, colors: rest.colors, scales: rest.scales, assets: draft };
        baseRest = rest;
        hist.clear(); // an older step would take off what was added elsewhere
        t.say("Saved to your avatar.", "good"); t.saved();
      } else { if (look) take(look); t.say("why" in r ? r.why : "Your avatar changed on Roblox. Look again, then save.", "bad"); }
      changed();
    },
  };
}
