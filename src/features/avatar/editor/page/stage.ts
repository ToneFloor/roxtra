// The left side: your avatar. First Roblox's own small picture, which is there at once; the 3D engine loads behind it and takes over.
import { h, report, type Ctx } from "../../../../core";
import { thumb } from "../../../../core/lookups";
import { enter, exit, iconButton } from "../../../../ui";
import { iRefresh } from "../../../../ui/icons";
import type { Engine, Handles, Play } from "./engine";
import type { Doc } from "./state";

export type Stage = ReturnType<typeof makeStage>;
export const EDITOR_KEYS = { effects: "rxav.s-postprocessing", exact: "rxav.s-rbfquality", muted: "rxav.s-mute-sounds", counter: "rxav.s-show-accessory-counter", recovery: "rxav.s-recovery-outfit" } as const;
export type Prefs = Record<keyof typeof EDITOR_KEYS, boolean>;
const DEFAULTS: Prefs = { effects: false, exact: false, muted: false, counter: false, recovery: true };
export async function readPrefs(): Promise<Prefs> {
  const have = await chrome.storage.local.get(Object.values(EDITOR_KEYS)).catch(() => ({} as Record<string, unknown>));
  return Object.fromEntries(Object.entries(EDITOR_KEYS).map(([k, key]) => { const v = have[key]; return [k, typeof v === "boolean" ? v : v === "true" ? true : v === "false" ? false : DEFAULTS[k as keyof Prefs]]; })) as Prefs;
}

export function makeStage(ctx: Ctx, me: number, prefs: Promise<Prefs>, dark: boolean) {
  const still = h("img", { class: "still", alt: "" }), box = h("div", { class: "canvas", tabindex: 0, role: "img", "aria-label": "Your avatar in 3D. Drag to turn, Shift and drag to move, scroll to zoom, space to jump." }), status = h("div", { class: "status", role: "status" });
  const over = document.createElementNS("http://www.w3.org/2000/svg", "svg"), top = h("div", { class: "over" });
  over.setAttribute("class", "handles"); over.setAttribute("aria-hidden", "true");
  const centre = iconButton({ icon: iRefresh, label: "Back to the middle", kind: "normal", onPress: () => engine?.recentre() });
  centre.el.classList.add("centre"); centre.el.hidden = true;
  const el = h("div", { class: "stage" }, still, box, over as unknown as HTMLElement, top, centre.el, status);
  thumb(ctx, "users/avatar", me, "420x420").then((src) => { if (src && !engine) { still.src = src; still.classList.add("on"); } }, () => {});

  let engine: Engine | null = null, wanted: Doc | null = null, seen = false, said = 0;
  const tell = (text: string, wait = 0) => { clearTimeout(said); said = window.setTimeout(() => { status.textContent = text; }, wait); };
  tell("Loading 3D…", 600);
  async function boot(): Promise<Engine> {
    const [{ startEngine }, p] = await Promise.all([import("./engine"), prefs]);
    const e = await startEngine(box, { effects: p.effects, exact: p.exact, muted: p.muted, dark, me }, (s) => {
      if (s.state === "loading") return tell("Loading 3D…", 500);
      if (s.state === "error") return tell(s.text ?? "");
      tell(s.text ?? "");
      if (!seen) { seen = true; still.classList.remove("on"); box.classList.add("on"); performance.mark("rx-avatar-shown"); }
    }, ctx.signal);
    engine = e;
    e.onFree((free) => { if (free && centre.el.hidden) { centre.el.hidden = false; void enter(centre.el, { from: "scale" }); } else if (!free && !centre.el.hidden) void exit(centre.el, { remove: false }); });
    if (wanted) e.show(wanted);
    return e;
  }
  const started = new Promise((ok) => requestAnimationFrame(() => setTimeout(ok))).then(boot); // the page is drawn first
  started.catch((e: unknown) => { if (ctx.signal.aborted) return; report("avatar 3d", e); still.classList.add("on"); tell("3D couldn't start in this browser. You can still change your avatar and save it."); });
  ctx.on(box, "keydown", (e) => { if (e.code === "Space" && e.isTrusted) { e.preventDefault(); engine?.jump(); } });
  return {
    el, top, over, box, started,
    get engine() { return engine; },
    show(d: Doc) { wanted = d; engine?.show(d); },
    play(what: Play) { engine?.play(what); },
    /** R6 has no swim, run or emotes of its own: Roblox plays the next best thing. */
    act(what: Play, type: string | null) {
      if (type !== "R6" || !what || "file" in what) engine?.play(what);
      else if ("emote" in what) engine?.play({ move: (["dance1", "dance2", "dance3"] as const)[what.emote % 3]! });
      else engine?.play({ move: what.move === "swim" || what.move === "run" ? "walk" : what.move });
    },
    handles: (id: number): Handles | null => engine?.handles(id) ?? null,
    say: tell,
  };
}
