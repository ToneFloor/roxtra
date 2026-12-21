// The only way this area changes the account. Every change goes through here, in this order:
//   the account the user saw is still signed in -> what is worn is read again, and unreadable means stop -> the edit is made on that, so
//   something changed elsewhere is never undone -> what would happen is still what the user agreed to -> each request is on the allow list and
//   sent once -> what is worn now is read back and reported.
// The press comes before: a kit button or confirm() (they only answer to the real thing). No requests of its own: `net` is handed in.
import type { Ctx } from "../../../core";
import { diffLooks, describeDiff, type Diff } from "../look/diff";
import { parseEmoteResult } from "../look/emotes";
import { readAvatar, UnreadableError } from "../look/read";
import { assertAllowedStep, AVATAR_URL, colorsStep, errorText, parseWearResult, scalesStep, wearOutfitSteps, wearStep, type Step } from "../look/steps";
import { parseThumbResult } from "../look/thumbcam";
import { isObj, type Look } from "../look/types";

export type Net = {
  read<T>(ctx: Ctx, url: string, o: { parse(raw: unknown): T; fresh?: boolean; private?: boolean; retry?: boolean }): Promise<T>;
  write(ctx: Ctx, url: string, o: { as: number; method?: string; body?: unknown }): Promise<unknown>;
  viewer(): Promise<number | null>;
};
/** Your change, made on what is worn right now. */
export type Edit = (cur: Look) => Look | { error: string };
export type Preview = { cur: Look; out: Look; diff: Diff; lines: string[] };
export type Outcome =
  | { state: "done"; look: Look | null }
  /** Nothing was sent, or Roblox said no and nothing changed. */
  | { state: "refused"; why: string }
  /** What the user agreed to is not what would happen any more. Show `preview` and ask again. */
  | { state: "changed"; preview: Preview }
  /** Some of it went through. `before` is what was worn: change to it again to go back, or to `target` to finish. */
  | { state: "partly"; why: string; look: Look | null; before: Look; target: Look }
  /** No answer, so it may have worked. Never sent again by itself. */
  | { state: "unknown"; why: string; look: Look | null };

export const SWITCHED = "You switched accounts. Reload the page to go on.";
const NO_ANSWER = "Roblox did not answer, so this may have worked. Look at your avatar before you try again.";
type Failure = { state: "refused" | "unknown"; why: string };

/** A 4xx is a clear no. Anything else (no answer, a server error, a page that is closing) could have worked. */
export function failure(e: unknown): Failure {
  const x = isObj(e) || e instanceof Error ? e as { status?: unknown; body?: unknown; message?: unknown } : {};
  if (typeof x.status === "number" && x.status >= 400 && x.status < 500 && x.status !== 408) {
    return { state: "refused", why: x.status === 429 ? "Roblox wants us to wait a moment. Try again in a minute." : x.status === 401 ? "Roblox says you are not signed in. Reload the page." : errorText(x.body, "Roblox refused the change.") };
  }
  return { state: "unknown", why: NO_ANSWER };
}
/** A 200 can still be a no. null: it worked. */
export function refusal(step: Step, answer: unknown, nameOf: (id: number) => string): string | null {
  if (step.url.endsWith("/set-wearing-assets")) {
    const r = parseWearResult(answer);
    return r.ok ? null : `Roblox did not wear ${r.invalid.map(nameOf).join(", ") || "some items"} (not owned, off sale or not wearable).`;
  }
  if (!step.url.endsWith("/v4/avatar")) return isObj(answer) && answer.success === false ? "Roblox refused the change." : null;
  if ((step.body as { updateTypes: unknown[] }).updateTypes.includes("UpdateThumbnailCustomizations")) {
    const r = parseThumbResult(answer);
    return r.ok ? null : `Roblox did not accept it${r.errors.length ? ` (${r.errors.join("; ")})` : ""}.`;
  }
  const r = parseEmoteResult(answer);
  return r.ok ? null : `Roblox did not accept ${r.invalid.map(nameOf).join(", ") || "the emote change"} (not owned or not an emote).`;
}

/** Only what differs. A new body type can change what is worn, so then everything is set. */
export function stepsFor(p: Preview, label?: string): Step[] {
  const { cur, out, diff: d } = p;
  if (d.type) return wearOutfitSteps(cur, out);
  return [
    ...(d.colors.length && out.colors ? [colorsStep(out.colors)] : []),
    ...(d.added.length || d.removed.length || d.metaChanged.length ? [wearStep(out.assets, label)] : []),
    ...(d.scales.length && out.scales ? [scalesStep(out.scales)] : []),
  ];
}
/** What the user agreed to, as one text. */
const agreed = (p: Preview) => p.lines.join("\n") + p.diff.metaChanged.map((a) => JSON.stringify(a.meta)).join();

export function makeChanger(net: Net, turn: <T>(uid: number, run: () => Promise<T>) => Promise<T>, after: (look: Look) => void = () => {}) {
  /** Always from Roblox, never from a cache. Rejects when it can't be read. */
  const wornNow = (ctx: Ctx): Promise<Look> => net.read(ctx, AVATAR_URL, { parse: readAvatar, fresh: true, private: true, retry: false });
  const readBack = async (ctx: Ctx): Promise<Look | null> => { try { const l = await wornNow(ctx); after(l); return l; } catch { return null; } };
  const isSame = async (as: number) => as > 0 && await net.viewer().catch(() => null) === as;

  async function make(ctx: Ctx, edit: Edit): Promise<Preview | { error: string }> {
    let cur: Look;
    try { cur = await wornNow(ctx); } catch (e) { return { error: e instanceof UnreadableError ? e.message : "Your avatar could not be read, so nothing was changed. Try again." }; }
    const out = edit(cur);
    if ("error" in out) return out;
    const diff = diffLooks(cur, out);
    return { cur, out, diff, lines: describeDiff(diff) };
  }
  async function sendAll(ctx: Ctx, as: number, steps: readonly Step[], nameOf: (id: number) => string): Promise<{ sent: number; failed: Failure | null }> {
    let sent = 0;
    for (const s of steps) {
      assertAllowedStep(s);
      if (!await isSame(as)) return { sent, failed: { state: "refused", why: SWITCHED } };
      try {
        const no = refusal(s, await net.write(ctx, s.url, { as, method: s.method, body: s.body }), nameOf);
        if (no) return { sent, failed: { state: "refused", why: no } };
        sent++;
      } catch (e) { return { sent, failed: failure(e) }; }
    }
    return { sent, failed: null };
  }

  return {
    wornNow,
    /** What would happen. Changes nothing. */
    preview: make,
    /** `shown`: the preview the user agreed to. Without it, only for a change that is plain from the button itself (one item on or off). */
    change: (ctx: Ctx, as: number, edit: Edit, o: { shown?: Preview; label?: string } = {}): Promise<Outcome> => turn(as, async (): Promise<Outcome> => {
      if (!await isSame(as)) return { state: "refused", why: SWITCHED };
      const p = await make(ctx, edit);
      if ("error" in p) return { state: "refused", why: p.error };
      if (o.shown && agreed(o.shown) !== agreed(p)) return { state: "changed", preview: p };
      if (p.diff.noop) return { state: "done", look: p.cur };
      const names = new Map([...p.cur.assets, ...p.out.assets].map((a) => [a.id, a.name]));
      const { sent, failed } = await sendAll(ctx, as, stepsFor(p, o.label), (id) => names.get(id) ?? `#${id}`);
      const look = await readBack(ctx);
      if (!failed) return { state: "done", look };
      // no answer, but the avatar is what we asked for: it worked
      if (failed.state === "unknown") return look && diffLooks(look, p.out).noop ? { state: "done", look } : { state: "unknown", why: failed.why, look };
      const moved = sent > 0 || !look || !diffLooks(p.cur, look).noop;
      return moved ? { state: "partly", why: failed.why, look, before: p.cur, target: p.out } : { state: "refused", why: failed.why };
    }),
    /** One request that does not touch the worn look: emotes, thumbnail camera, saving an outfit. `build` reads fresh and may refuse. */
    send: (ctx: Ctx, as: number, build: () => Promise<Step | { error: string }>, nameOf: (id: number) => string = (id) => `#${id}`): Promise<{ state: "done" } | Failure> => turn(as, async () => {
      if (!await isSame(as)) return { state: "refused", why: SWITCHED } as const;
      let step: Step | { error: string };
      try { step = await build(); } catch (e) { return { state: "refused", why: e instanceof UnreadableError ? e.message : "Roblox could not be asked what is saved now, so nothing was changed. Try again." } as const; }
      if ("error" in step) return { state: "refused", why: step.error } as const;
      return (await sendAll(ctx, as, [step], nameOf)).failed ?? { state: "done" } as const;
    }),
  };
}
export type Changer = ReturnType<typeof makeChanger>;
