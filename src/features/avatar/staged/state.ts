// The staged editor's draft. Every press changes only the draft; Save is the one request. It makes the user's changes again on what is worn at
// that moment, so a hat added in another tab or in the app stays on.
import type { Edit, Outcome, Rules, WAsset } from "../api/avatar.shared";
import { History, rebase, sameLook, savePlan, stageToggle } from "../look/draft";
import { whole } from "../look/diff";
import { withRefine, type Refine } from "../look/refine";
import type { Look } from "../look/types";

export type Say = (text: string, tone?: "good" | "bad") => void;
export type StageTools = {
  say: Say;
  /** The one writer. */
  change(edit: Edit): Promise<Outcome>;
  /** Roblox has the new look. */
  saved(): void;
};
export type Stage = ReturnType<typeof makeStage>;

export function makeStage(first: Look, rules: Rules, t: StageTools) {
  let base = first, draft: WAsset[] = first.assets, sel = 0, busy = false, era = 0, before: WAsset[] | null = null;
  const hist = new History<WAsset[]>(), runs = new Set<() => void>();
  const changed = () => { if (sel && !draft.some((a) => a.id === sel)) sel = 0; for (const r of [...runs]) r(); };
  const wait = (): boolean => { if (busy) t.say("Your avatar is being saved. One moment."); return busy; };
  const dirty = () => !sameLook(draft, base.assets);
  /** One finished change. */
  function commit(next: WAsset[]): void {
    if (wait() || JSON.stringify(next) === JSON.stringify(draft)) return;
    hist.record(draft); draft = next; changed();
  }
  /** Roblox has something else than we thought: the user's changes go on top of it. */
  function take(l: Look, quiet = false): void {
    const same = sameLook(l.assets, base.assets) && JSON.stringify([l.type, l.colors, l.scales]) === JSON.stringify([base.type, base.colors, base.scales]);
    if (busy || same) return;
    const kept = dirty(), was = new Set(base.assets.map((a) => a.id)), added = draft.filter((a) => !was.has(a.id));
    draft = kept ? rebase(base.assets, draft, l.assets, rules) : l.assets;
    base = l; before = null; hist.clear();
    const lost = added.filter((a) => !draft.some((x) => x.id === a.id));
    if (quiet) return changed();
    if (lost.length) t.say(`Your avatar changed on Roblox and there is no room for ${lost.map((a) => a.name).join(", ")} any more. Your other changes are kept.`, "bad");
    else if (kept) t.say("Your avatar changed on Roblox. Your unsaved changes are kept on top.");
    changed();
  }
  const edit: Edit = (cur) => {
    const next = savePlan(rebase(base.assets, draft, cur.assets, rules), rules), was = new Set(base.assets.map((a) => a.id)), lost = draft.filter((a) => !was.has(a.id) && !next.some((x) => x.id === a.id));
    return lost.length ? { error: `Your avatar changed on Roblox and there is no room for ${lost.map((a) => a.name).join(", ")} any more. Nothing was saved.` } : whole({ ...cur, assets: next });
  };
  return {
    rules,
    get base() { return base; }, get draft() { return draft; }, get sel() { return sel; }, get busy() { return busy; },
    get canUndo() { return !busy && hist.canUndo; }, get canRedo() { return !busy && hist.canRedo; },
    dirty, commit, take, edit,
    watch(run: () => void): void { runs.add(run); run(); },
    select(id: number): void { sel = draft.some((a) => a.id === id) ? id : 0; changed(); },
    /** false: it does not fit, and the user was told. */
    toggle(item: WAsset): boolean {
      if (wait()) return false;
      const r = stageToggle(draft, item, rules);
      if ("error" in r) { t.say(`Not added. ${r.error}`, "bad"); return false; }
      commit(r.assets);
      t.say(`${r.action === "add" ? "Added" : "Took off"} ${item.name}${r.replaced.length ? ` instead of ${r.replaced.map((x) => x.name).join(", ")}` : ""}. Not saved yet.`);
      return true;
    },
    // a slider or a handle: one undo step from the first move to the release
    begin(): void { if (!busy) before ??= draft; },
    refine(id: number, r: Refine): void { if (busy) return; const w = withRefine(draft, id, r, rules); if ("assets" in w) { draft = w.assets; changed(); } },
    end(): void { const was = before; before = null; if (was && JSON.stringify(was) !== JSON.stringify(draft)) hist.record(was); changed(); },
    undo(): void { const p = busy ? undefined : hist.undo(draft); if (p) { draft = p; changed(); } },
    redo(): void { const n = busy ? undefined : hist.redo(draft); if (n) { draft = n; changed(); } },
    /** Counts up: what was asked for before it is not put on any more. */
    get era() { return era; },
    discard(): void { if (busy || !dirty()) return; era++; commit(base.assets); t.say("Your changes are gone. Undo brings them back."); },
    async save(): Promise<void> {
      if (busy || !dirty()) return;
      busy = true; changed(); t.say("Saving…");
      const r = await t.change(edit).catch((e: unknown): Outcome => ({ state: "refused", why: e instanceof Error ? e.message : "Nothing was sent. Try again." }));
      busy = false;
      const look = "look" in r ? r.look : null;
      if (r.state === "done") { if (look) { base = look; draft = look.assets; } else base = { ...base, assets: draft }; hist.clear(); t.say("Saved to your avatar.", "good"); t.saved(); } // an older step would take off what was added elsewhere
      else { if (look) take(look, true); t.say("why" in r ? r.why : "Your avatar changed on Roblox. Look again, then save.", "bad"); }
      changed();
    },
  };
}
