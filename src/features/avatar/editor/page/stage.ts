// The left side: your avatar. First Roblox's own small picture, which is there at once; the 3D engine loads behind it and takes over.
import { h, report, type Ctx } from "../../../../core";
import { thumb } from "../../../../core/lookups";
import { enter, exit, iconButton } from "../../../../ui";
import { failed } from "../../../../ui/flow.shared";
import { iFull } from "../../../../ui/icons";
import { toast } from "../../../../ui/toast.shared";
import type { Ahead, Engine, Handles, Play } from "./engine";
import type { Doc } from "./state";

export type Stage = ReturnType<typeof makeStage>;
export const EDITOR_KEYS = { effects: "rxav.s-postprocessing", exact: "rxav.s-rbfquality", muted: "rxav.s-mute-sounds", counter: "rxav.s-show-accessory-counter", recovery: "rxav.s-recovery-outfit" } as const;
export type Prefs = Record<keyof typeof EDITOR_KEYS, boolean>;
const DEFAULTS: Prefs = { effects: false, exact: false, muted: false, counter: false, recovery: true };
const HINT = "Drag to turn, right-drag to move the camera", MOVED = "rxav.s-moved";
export async function readPrefs(): Promise<Prefs> {
  const have = await chrome.storage.local.get(Object.values(EDITOR_KEYS)).catch(() => ({} as Record<string, unknown>));
  return Object.fromEntries(Object.entries(EDITOR_KEYS).map(([k, key]) => { const v = have[key]; return [k, typeof v === "boolean" ? v : v === "true" ? true : v === "false" ? false : DEFAULTS[k as keyof Prefs]]; })) as Prefs;
}

export function makeStage(ctx: Ctx, me: number, prefs: Promise<Prefs>, dark: boolean) {
  const still = h("img", { class: "still", alt: "" }), box = h("div", { class: "canvas", tabindex: 0, role: "img", "aria-label": "Your avatar in 3D. Drag or use the left and right arrow keys to turn it, drag with the right button to move the camera, Shift and drag to slide it, scroll to zoom, space to jump." }), status = h("div", { class: "status small", role: "status" });
  const over = document.createElementNS("http://www.w3.org/2000/svg", "svg"), top = h("div", { class: "over" });
  over.setAttribute("class", "handles"); over.setAttribute("aria-hidden", "true");
  const centre = iconButton({ icon: iFull, label: "Reset view", kind: "normal", onPress: () => engine?.recentre() });
  centre.el.classList.add("centre"); centre.el.hidden = true;
  const el = h("div", { class: "stage" }, still, box, over as unknown as HTMLElement, status, top, centre.el); // a long line goes under the tools, never over them
  thumb(ctx, "users/avatar", me, "420x420").then((src) => { if (src) { still.src = src; if (!seen) still.classList.add("on"); } }, () => {});

  /** null: there is none. undefined: it is on its way. */
  let engine: Engine | null | undefined, /** chosen before 3D was there */ early: Play | undefined, ahead: Ahead & { exact: boolean } | null = null, wanted: Doc | null = null, seen = false, said = 0, started: Promise<Engine>;
  const tell = (text: string, wait = 0) => { clearTimeout(said); said = window.setTimeout(() => { status.textContent = text; }, wait); };
  tell("Loading 3D…", 600);
  let hint = ""; void chrome.storage.local.get(MOVED).then((v) => { if (!v[MOVED]) hint = HINT; }, () => {}); // until the first drag in this browser
  const users = new Set<(e: Engine | null) => void>(), redo = () => { if (wanted) engine?.show(wanted); };
  const free = (on: boolean) => { if (on && hint) { if (status.textContent === hint) tell(""); hint = ""; void chrome.storage.local.set({ [MOVED]: true }).catch(() => {}); } if (on && centre.el.hidden) { centre.el.hidden = false; void enter(centre.el, { from: "scale" }); } else if (!on && !centre.el.hidden) void exit(centre.el, { remove: false }); };
  /** Stays until something else is said. */
  const fail = (what: string, e: unknown, again: () => void) => { clearTimeout(said); const el = failed(what, e, () => { tell("Loading 3D…"); again(); }), press = el.querySelector("button"); if (press) press.style.pointerEvents = "auto"; status.replaceChildren(el); }; // the text lets the mouse through to the avatar
  /** The files of the first avatar are on their way as soon as it is known, whether the 3D code is here or not. */
  const ask = () => { if (ahead && wanted && !ahead.d) { ahead.d = wanted; ahead.made = ahead.link.make(wanted.look, wanted.bg?.id ?? null, ahead.exact, [], me); } };
  async function boot(): Promise<Engine> {
    const end = new AbortController(), signal = AbortSignal.any([ctx.signal, end.signal]);
    try {
      const linked = Promise.all([import("../engine/link"), prefs]).then(([m, p]) => { signal.throwIfAborted(); ahead = { link: m.makeLink(signal), d: null, made: null, exact: p.exact }; ask(); });
      const [{ startEngine }, p] = await Promise.all([import("./engine"), prefs, linked]);
      const e = await startEngine(box, { effects: p.effects, exact: p.exact, muted: p.muted, dark, me }, (s) => {
        if (s.state === "loading") return tell("Loading 3D…", 500);
        if (s.state === "unmoved") return void toast({ text: "That movement couldn't be loaded", kind: "bad" });
        if (s.state === "error") return fail(s.text ?? "", null, redo);
        if (s.state === "lost") { end.abort(); box.replaceChildren(); box.classList.remove("on"); seen = false; free(false); return none("The 3D view stopped.", new Error("WebGL context lost")); }
        if (s.again) fail(s.text ?? "", new Error("No answer"), redo); else tell(s.text ?? hint);
        if (!seen) { seen = true; still.classList.remove("on"); box.classList.add("on"); performance.mark("rx-avatar-shown"); }
      }, signal, ahead);
      engine = e; e.onFree(free);
      if (wanted) e.show(wanted);
      if (early !== undefined) { e.play(early); early = undefined; }
      return e;
    } catch (x) { end.abort(); box.replaceChildren(); throw x; }
  }
  const painted = new Promise((ok) => requestAnimationFrame(() => setTimeout(ok))); // the page is drawn first
  /** Without 3D the editor goes on, with Roblox's small picture. */
  const none = (what: string, e: unknown) => { report("avatar 3d", e); engine = null; still.classList.add("on"); fail(`${what} You can still change your avatar and save it.`, e, () => { if (engine !== null) return; prefs = readPrefs(); started = start(); }); for (const run of users) run(null); };
  function start(): Promise<Engine> {
    engine = undefined; const mine = painted.then(boot); mine.then((e) => { for (const run of users) run(e); }, (e: unknown) => { if (!ctx.signal.aborted) none("3D couldn't start in this browser.", e); }); return mine;
  }
  started = start();
  const play = (what: Play): void => { if (engine) engine.play(what); else early = what; };
  ctx.on(box, "keydown", (e) => { if (e.code === "Space" && e.isTrusted) { e.preventDefault(); engine?.jump(); } const way = { ArrowLeft: -10, ArrowRight: 10 }[e.key]; if (way && e.isTrusted && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); engine?.turn(way); } });
  return {
    el, top, over, box, /** the newest try */ get started() { return started; },
    get engine() { return engine; },
    /** `run` hears the engine as soon as there is one, and every later one. null: there is none, or it was lost. */
    on3D(run: (e: Engine | null) => void, signal: AbortSignal) { users.add(run); signal.addEventListener("abort", () => { users.delete(run); }, { once: true }); if (engine !== undefined) run(engine); },
    show(d: Doc) { wanted = d; if (engine) engine.show(d); else ask(); },
    play,
    /** R6 has no swim, run or emotes of its own: Roblox plays the next best thing. */
    act(what: Play, type: string | null) {
      if (type !== "R6" || !what || "file" in what) play(what);
      else if ("emote" in what) play({ move: (["dance1", "dance2", "dance3"] as const)[what.emote % 3]! });
      else play({ move: what.move === "swim" || what.move === "run" ? "walk" : what.move });
    },
    handles: (id: number): Handles | null => engine?.handles(id) ?? null,
    say: tell,
  };
}
