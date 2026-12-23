// What the Switch Accounts window shows and what each button does. No drawing here (pages/switcher.ts), so Node can test it.
// The list comes first, from what is stored; who is really signed in is asked right after and corrects it. Nothing here decides whether a
// switch is safe: the worker checks that itself when it is asked.
import { LEAVE, unlock } from "../link";
import type { Ask, PublicAccount, Refusal, State, Who } from "../link";

export type Action = { id?: "add" | "manage" | "save"; label: string; /** The one filled button. */ main?: boolean; /** Changes a saved login or who is signed in: needs a press on a window that is plainly visible. */ signs?: true; run(): Promise<void> };
export type Row = { who: Who; avatar: string; label: string; color: string; /** Switch to it. Without: it is the one signed in. */ press?(): Promise<void> };
export type View =
  | { kind: "list"; now: Row | null; save: Action | null; /** Not known yet who is signed in. */ checking: boolean; rows: Row[]; warn: { text: string; again: Action } | null; error: string; actions: Action[] }
  | { kind: "lock"; error: string; unlock(pass: string): Promise<void>; actions: Action[] }
  | { kind: "say"; text: string; /** Pieces of the text that name an account: masked in Streamer mode. */ names?: string[]; /** Something went wrong. */ bad: boolean; actions: Action[] };

export function switcher(o: { ask: Ask; manage(): void; /** The kit's confirm. */ sure(o: typeof LEAVE): Promise<boolean>; show(view: View): void; busy(on: boolean, at: Action | Row | null): void }) {
  let st: State | undefined, checking = false, running = false, turn = 0, late: (() => void) | null = null;
  const nameOf = (w: Who) => w.displayName || w.name;
  const manage = (label = "Manage accounts", main = false): Action => ({ id: "manage", label, main, run: async () => o.manage() });
  const act = (label: string, run: () => Promise<unknown>, more: Partial<Action> = {}): Action => { const a: Action = { label, ...more, run: () => go(a, run) }; return a; };
  const say = (text: string, bad: boolean, ...actions: Action[]) => { turn++; o.show({ kind: "say", text, bad, actions }); };

  /** One thing at a time. A switch or a sign-in reloads this page's tab, so only a failure draws again. */
  async function go(at: Action | Row | null, run: () => Promise<unknown>): Promise<void> {
    if (running) return;
    running = true; o.busy(true, at);
    try { await run(); } catch (e) { failed(e as Refusal); } finally { running = false; o.busy(false, at); const l = late; late = null; l?.(); }
  }
  const refresh = (label: string, main = false) => act(label, load, { main });

  function failed(e: Refusal): void {
    const { code, message } = e;
    // the worker does not know this window: no real press opened it, so say nothing about the accounts
    if (code === "sender" || code === "private") return say(code === "private" ? message : "Close this window and open it again from the gear menu.", true);
    if (code === "changed") return say("The browser login changed. Refresh to see who's logged in.", true, refresh("Refresh accounts", true), manage());
    if (code === "restore") return say("Recovery is unfinished. Open Manage accounts to review the backup.", true, manage(undefined, true));
    if (code === "damaged") return say(message, true, manage(undefined, true));
    // dead or blocked: only a real sign-in helps, and Roblox shows a ban notice right after it
    if (code === "expired" || code === "moderated") return say(message, true, act("Log in to that account", () => o.ask("addAnother"), { main: true, signs: true }), refresh("Back to accounts"));
    if ((code === "locked" || code === "off") && st) { st = code === "locked" ? { ...st, unlocked: false } : { ...st, enabled: false }; return draw(message); }
    if (code === "locked" || code === "off") return say(message, true, manage());
    if (!st || st.unlocked) return say(message || "Couldn't verify who's logged in.", true, refresh("Refresh accounts", true), manage());
    draw(message);
  }

  const switchTo = (at: Action | Row, a: PublicAccount, how: "save" | "force" | "" = "") => go(at, async () => {
    if (how === "save") await o.ask("saveCurrent", { from: st?.current?.userId });
    try { await o.ask("switch", { id: a.id, force: how === "force", from: st?.current?.userId ?? null }); }
    catch (e) {
      if ((e as Refusal).code !== "unsaved" || !st) throw e;
      st = { ...st, current: (e as Refusal).current ?? null }; // not who this list shows any more
      askSave(st.current, a);
    }
  });
  /** Leaving an account that isn't saved can lose it, so ask first. */
  function askSave(cur: Who | null, a: PublicAccount): void {
    const save: Action = { label: "Save and switch", main: true, signs: true, run: () => switchTo(save, a, "save") }, force: Action = { label: "Switch without saving", run: async () => { if (await o.sure(LEAVE)) await switchTo(force, a, "force"); } };
    const names = [...(cur ? [`${nameOf(cur)} (@${cur.name})`] : []), "@" + a.name];
    turn++; checking = false; // the answer to a check still under way is not used any more
    o.show({ kind: "say", bad: false, names, text: cur ? `${nameOf(cur)} (@${cur.name}) is not saved. Save it before switching to @${a.name} or you may need to log in again.`
      : `ROXTRA couldn't tell which account is logged in. If you switch to @${a.name}, you may need to log in again to return.`,
    actions: [...(cur ? [save] : []), force, { label: "Back", run: async () => draw() }] });
  }

  function draw(error = ""): void {
    const s = st!;
    if (!s.enabled) return say(error || "The account switcher is turned off in ROXTRA settings.", !!error);
    if (!s.locked) return say("Choose a passphrase first. ROXTRA uses it to encrypt the accounts you save on this device.", false, manage("Set a passphrase", true));
    if (!s.unlocked) {
      let typed = "";
      return o.show({ kind: "lock", error, unlock: (pass) => { typed = pass; return go(null, async () => { await unlock(o.ask, () => typed); await load(); }); }, actions: [manage()] });
    }
    const guess = checking && !s.current ? s.accounts.find((a) => a.userId === s.likely) : undefined;
    const cur = s.current ?? guess ?? null, saved = cur && s.accounts.find((a) => a.userId === cur.userId);
    const row = (w: Who, a?: PublicAccount): Row => ({ who: { userId: w.userId, name: w.name, displayName: w.displayName }, avatar: a?.avatar ?? "", label: a?.label ?? "", color: a?.color ?? "" });
    o.show({
      kind: "list", error, checking: checking && !cur && s.signedIn, now: cur && row(cur, saved ?? undefined),
      save: cur && !saved ? act("Save", async () => { await o.ask("saveCurrent", { from: cur.userId }); await load(); }, { id: "save", main: true, signs: true }) : null,
      rows: s.accounts.filter((a) => a !== saved).map((a) => { const r: Row = row(a, a); r.press = async () => cur && !saved ? askSave(cur, a) : switchTo(r, a); return r; }),
      warn: !checking && !cur && s.signedIn ? { text: "Couldn't verify who's logged in.", again: refresh("Refresh") } : null,
      actions: [act("Add an account", () => o.ask("addAnother"), { id: "add", signs: true }), manage()],
    });
  }

  /** The stored list at once, then the check. The check runs by itself: the list can be used meanwhile. */
  async function load(): Promise<void> {
    const mine = ++turn;
    st = undefined;
    st = await o.ask<State>("state", { check: false });
    checking = st.enabled && st.locked && st.unlocked;
    if (mine !== turn) return;
    draw();
    if (!checking) return;
    const then = (run: () => void) => { const now = () => { if (mine === turn) { checking = false; run(); } }; if (running) late = now; else now(); };
    void o.ask<State>("state").then((s) => then(() => { st = s; draw(); }), (e: Refusal) => then(() => {
      // Roblox did not answer: the saved accounts are still good to use
      if (["net", "rate", "error"].includes(e.code ?? "error")) draw(); else failed(e);
    }));
  }
  return { start: () => go(null, load) };
}
