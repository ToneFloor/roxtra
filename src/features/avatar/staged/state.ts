// The staged editor's draft: every press changes only this, Save sends it once. Made again on what is worn at that moment, so nothing changed elsewhere is undone.
import type { Edit, Outcome } from "../api/avatar.shared";
import { whole } from "../look/diff";
import { History, rebase, sameLook, savePlan, stageToggle } from "../look/draft";
import { mergeRefine, refineOf, withRefine, type Refine } from "../look/refine";
import type { Look, Rules, WAsset } from "../look/types";
import { stableStringify } from "../viewer/model.shared";

export type Say = (text: string, tone?: "good" | "bad") => void;
export type StageTools = {
  say: Say;
  /** The one writer: reads what is worn, gives it to `edit` and sends the answer once. */
  change(edit: Edit): Promise<Outcome>;
  /** Roblox has the new look. */
  saved(): void;
};
const BUSY = "Your avatar is being saved. Wait a moment, then try again.";
const names = (l: readonly WAsset[]): string => l.map((a) => a.name).join(", ");

export function makeStage(first: Look, rules: Rules, { say, change, saved }: StageTools) {
  let base = first, draft: WAsset[] = [...first.assets], sel = 0, busy = false, era = 0;
  /** The draft an open drag started from. */
  let from: WAsset[] | null = null;
  /** The newest look heard while saving. */
  let heard: Look | null = null;
  const steps = new History<WAsset[]>(), runs: (() => void)[] = [];

  const dirty = (): boolean => !sameLook(base.assets, draft), moved = (): boolean => !!from && !sameLook(from, draft);
  function tell(): void {
    sel = draft.find(({ id }) => id === sel)?.id ?? 0;
    for (const run of [...runs]) run();
  }
  /** Ends an open drag as a step of its own. Before everything else that changes the draft or the steps. */
  function close(): void { if (from && moved()) steps.record(from); from = null; }
  function step(next: readonly WAsset[]): void {
    close();
    if (!sameLook(draft, next)) { steps.record(draft); draft = [...next]; }
    tell();
  }
  /** What the user added and `list` has no room for. */
  const leftOut = (list: readonly WAsset[], mine: readonly WAsset[], old: readonly WAsset[]): WAsset[] => mine.filter((a) => ![...list, ...old].some((b) => b.id === a.id));

  /** Roblox has `look`: the user's changes go on top. Gives what to say about it. */
  function adopt(look: Look): Parameters<Say> | null {
    const rest = (l: Look) => stableStringify([l.type, l.colors, l.scales]);
    if (sameLook(look.assets, base.assets) && rest(look) === rest(base)) return null;
    const old = base.assets, mine = draft, unsaved = dirty();
    base = look; draft = unsaved ? rebase(old, mine, look.assets, rules) : [...look.assets];
    from = null; steps.clear(); // an older step would bring the old list back. An open drag goes on from here: refine() opens it again
    tell();
    const out = unsaved ? leftOut(draft, mine, old) : [], kept = dirty();
    if (out.length) return [`Your avatar changed somewhere else, and there is no room for ${names(out)} any more.${kept ? " Your other changes are kept, but not saved yet." : ""}`, "bad"];
    return unsaved && kept ? ["Your avatar changed somewhere else. Your changes are kept, but not saved yet."] : null;
  }

  /** The changes as they are now: what is pressed after this is not in it. */
  function edit(): Edit {
    const old = base.assets, mine = draft;
    return (cur) => {
      const next = rebase(old, mine, cur.assets, rules), out = leftOut(next, mine, old);
      if (out.length) return { error: `There is no room for ${names(out)} any more, because your avatar changed somewhere else. Nothing was saved.` };
      return whole({ ...cur, assets: savePlan(next, rules) });
    };
  }
  async function save(): Promise<void> {
    if (busy || !dirty()) return;
    close(); busy = true; heard = null;
    let r: Outcome;
    try { tell(); say("Saving your avatar…"); r = await change(edit()); }
    catch (e) { r = { state: "refused", why: e instanceof Error && e.message || "Nothing was sent. Try again." }; }
    const late = heard as Look | null, look = "look" in r ? r.look : null;
    busy = false; heard = null;
    if (r.state === "done") {
      // without a look: what was heard meanwhile can be from before the save, so the changes go on top of it
      base = look ?? (late ? { ...late, assets: rebase(base.assets, draft, late.assets, rules) } : { ...base, assets: draft });
      draft = [...base.assets]; from = null; steps.clear();
      tell(); say("Your avatar is saved.", "good"); saved();
      return;
    }
    const why = "why" in r && r.why || "Your avatar changed meanwhile, so it was not saved. Look at it, then save again.";
    const news = look ? (adopt(look), null) : late ? adopt(late) : null;
    tell(); say(news ? `${why} ${news[0]}` : why, "bad");
  }

  return {
    rules,
    get base() { return base; }, get draft() { return draft; }, get sel() { return sel; }, get busy() { return busy; },
    get canUndo() { return !busy && (steps.canUndo || moved()); }, get canRedo() { return !busy && steps.canRedo; },
    /** Goes up with Discard: an item still being looked up then is not put on. */
    get era() { return era; },
    dirty, edit, save,
    /** `run` now and after every change. */
    watch(run: () => void): void { runs.push(run); run(); },
    /** One finished change. */
    commit(next: readonly WAsset[]): void { if (busy) say(BUSY); else step(next); },
    /** Roblox has something else than we thought. */
    take(look: Look, quiet = false): void {
      if (busy) { heard = look; return; }
      const news = adopt(look);
      if (news && !quiet) say(...news);
    },
    select(id: number): void { sel = id; tell(); },
    /** A press on an item. false: nothing changed, and the reason was said. */
    toggle(item: WAsset): boolean {
      if (busy) { say(BUSY); return false; }
      close();
      const r = stageToggle(draft, item, rules);
      if ("error" in r) { tell(); say(`${r.error}.`, "bad"); return false; }
      step(r.assets);
      say(`${r.action === "remove" ? `${item.name} is off` : `${item.name} is on${r.replaced.length ? `, ${names(r.replaced)} is off` : ""}`}. Not saved yet.`);
      return true;
    },
    /** A drag or a slider: everything until end() is one step. */
    begin(): void { if (!busy) from ??= draft; },
    refine(id: number, placement: Refine): void {
      if (busy) return;
      const r = withRefine(draft, id, placement, rules);
      if ("error" in r) return;
      const start = (from ??= draft).find((a) => a.id === id), was = start && refineOf(start);
      /** But for rounding: Roblox saves more decimals than a drag gives. */
      const same = (a: WAsset) => !!was && stableStringify(mergeRefine(was, refineOf(a), was)) === stableStringify(was);
      draft = r.assets.map((a) => {
        if (a.id !== id || !start) return a;
        if (same(a)) return start; // back where it began is no change
        if (start.meta?.["version"] !== undefined) return a;
        const { version: _, ...meta } = a.meta!; // added by withRefine: here it would ask for a new model, and what is sent gets one anyway
        return { ...a, meta };
      });
      tell();
    },
    /** Tells also without a drag: a number box left empty shows its number again. */
    end(): void { close(); tell(); },
    undo(): void { if (busy) return; close(); draft = steps.undo(draft) ?? draft; tell(); },
    redo(): void { if (busy) return; close(); draft = steps.redo(draft) ?? draft; tell(); },
    discard(): void {
      if (busy || !dirty()) return;
      era++; step(base.assets); say("Your changes are gone. Undo brings them back.");
    },
  };
}
export type Stage = ReturnType<typeof makeStage>;
