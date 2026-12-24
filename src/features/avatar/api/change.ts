// The only way this area changes the account. Every change goes through here, in this order:
//   the account the user saw is still signed in -> what is worn is read again, and unreadable means stop -> the edit is made on that, so
//   something changed elsewhere is never undone -> what would happen is still what the user agreed to -> each request is on the allow list and
//   sent once -> what is worn now is read back, and only a change that shows there is reported as done.
// The press comes before: a kit button or confirm() (they only answer to the real thing). No requests of its own: `net` is handed in.
import { many } from "../../../core/format";
import { diffLooks, describeDiff, sameExtras, sorted, type Diff } from "../look/diff";
import { parseEmoteResult } from "../look/emotes";
import { readAvatar, UnreadableError } from "../look/read";
import { assertAllowedStep, AVATAR_URL, colorsStep, errorText, parseWearResult, scalesStep, wearOutfitSteps, wearStep, type Step } from "../look/steps";
import { parseThumbResult } from "../look/thumbcam";
import { isObj, type Look, type WAsset } from "../look/types";
import type { Life, Sent } from "../net";

export type Net = {
  read<T>(life: Life, url: string, o: { parse(raw: unknown): T; fresh?: boolean; private?: boolean; retry?: boolean; hidden?: boolean }): Promise<T>;
  /** core/net: checks who is signed in, sends once, never throws for a failure. */
  write(life: Life, url: string, o: { as: number; method?: "POST" | "PATCH"; body?: unknown }): Promise<Sent<unknown>>;
  /** Who Roblox says is signed in right now. */
  viewer(life: Life): Promise<number | null | undefined>;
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
  /** Some of it went through. `before` is what was worn: change to it again to go back, or to `target` to finish. `unseen`: the last answer is lost and the look can't be read, so it may be all of it: don't say "only part". */
  | { state: "partly"; why: string; unseen?: true; look: Look | null; before: Look; target: Look }
  /** No answer, so it may have worked. Never sent again by itself. */
  | { state: "unknown"; why: string; look: Look | null };

export const SWITCHED = "You switched accounts. Reload the page to go on.", UNCHECKED = "Couldn't check who is logged in. Try again.";
const NO_ANSWER = "Roblox did not answer, so this may have worked. Look at your avatar before you try again.", STOPPED = "Stopped before anything was sent.", HALF = "Roblox stopped answering half way.",
  /** Part of it is on for sure, the rest can't be seen. */ UNSEEN = "Maybe all of it is on: Roblox did not answer the last request. Look at your avatar before you try again.";
/** For what goes on when the pane it was asked in is gone: a change that has begun, and what is said about it. */
export const ALWAYS: Life = { signal: new AbortController().signal };
type Failure = { state: "refused" | "unknown"; why: string };
/** Nothing was sent. Who has left gets no answers any more, so that is the reason then and not Roblox. */
const refused = (ctx: Life, why: string) => ({ state: "refused", why: ctx.signal.aborted ? STOPPED : why }) as const;

/** Why a write did not go through, in words. */
export function failure(r: Exclude<Sent<unknown>, { state: "done" }>): Failure {
  if (r.state === "unknown") return { state: "unknown", why: NO_ANSWER };
  const why = { cancelled: STOPPED, account: SWITCHED, unchecked: UNCHECKED,
    rate: r.retryAfter ? `Roblox is limiting requests. Try again in ${many(Math.ceil(r.retryAfter), "second")}.` : "Roblox is limiting requests. Try again in a minute.",
    challenge: "Roblox wants a security check first. Change something in Roblox's own editor, then try again.", answer: "" }[r.why];
  return { state: "refused", why: why || (r.status === 401 ? "Roblox says you are not logged in. Reload the page." : errorText(r.body, "Roblox refused the change.")) };
}
/** A 200 can still be a no. null: it worked. */
export function refusal(step: Step, answer: unknown, nameOf: (id: number) => string): string | null {
  if (isObj(answer) && Array.isArray(answer.errors) && answer.errors.length) return errorText(answer, "Roblox refused the change.");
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
/** What the user agreed to, as one text. Items by id: two can have the same name. */
const agreed = ({ diff: d }: Preview): string => {
  const ids = (xs: readonly WAsset[]) => xs.map((a) => a.id).sort((a, b) => a - b);
  return sorted([ids(d.removed), ids(d.added), d.metaChanged.map((a) => [a.id, a.meta] as const).sort((a, b) => a[0] - b[0]), d.type, d.scales, d.colors]);
};
/** What Roblox said yes to and is still as it was. A value it rounds, or something else that changed meanwhile, is no failure. */
function untaken({ cur, diff: d }: Preview, now: Look): string[] {
  const was = new Map(cur.assets.map((a) => [a.id, a])), is = new Map(now.assets.map((a) => [a.id, a]));
  const stuck = (a: WAsset) => { const n = is.get(a.id); return !n || sameExtras(n, was.get(a.id)!); };
  return [
    ...d.added.filter((a) => !is.has(a.id)).map((a) => `${a.name} is not on`), ...d.removed.filter((a) => is.has(a.id)).map((a) => `${a.name} is still on`),
    ...d.metaChanged.filter(stuck).map((a) => `${a.name} is not adjusted`),
    ...(d.type && now.type === d.type.from ? [`the avatar is still ${d.type.from}`] : []),
    ...(d.scales.some((s) => now.scales && Math.abs(now.scales[s.key] - s.from) < 0.005) ? ["the body scales are not all set"] : []),
    ...(d.colors.some((c) => now.colors?.[c.key] === c.from) ? ["the body colors are not all set"] : []),
  ];
}

/** Roblox can be a moment behind itself, so "it did not take" is said only after a second look. */
const LOOK_AGAIN_MS = 2000;

export function makeChanger(net: Net, turn: <T>(uid: number, run: () => Promise<T>) => Promise<T>, after: (look: Look) => void = () => {},
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((go) => { setTimeout(go, ms); })) {
  /** Always from Roblox, never from a cache. Rejects when it can't be read. Also while the tab is out of sight, like every read inside a turn: waiting would keep all other tabs from changing the avatar. */
  const wornNow = (ctx: Life): Promise<Look> => net.read(ctx, AVATAR_URL, { parse: readAvatar, fresh: true, private: true, retry: false, hidden: true });
  /** `settled`: does it show what was asked for? If not, or without an answer, one more look; if that one fails, the first counts. */
  const readBack = async (ctx: Life, settled: (l: Look) => boolean): Promise<Look | null> => {
    let l = await wornNow(ctx).catch(() => null);
    if (!l || !settled(l)) { await sleep(LOOK_AGAIN_MS); l = await wornNow(ctx).catch(() => null) ?? l; }
    if (l) after(l);
    return l;
  };
  /** null: still `as`. Else why nothing may be sent. */
  const notThem = async (ctx: Life, as: number): Promise<string | null> => { const now = as > 0 ? await net.viewer(ctx).catch(() => undefined) : null; return now === undefined ? UNCHECKED : now === as ? null : SWITCHED; };

  async function make(ctx: Life, edit: Edit): Promise<Preview | { error: string }> {
    let cur: Look;
    try { cur = await wornNow(ctx); } catch (e) { return { error: e instanceof UnreadableError ? e.message : "Your avatar couldn't be read, so nothing was changed. Try again." }; }
    const out = edit(cur);
    if ("error" in out) return out;
    const diff = diffLooks(cur, out);
    return { cur, out, diff, lines: describeDiff(diff) };
  }
  async function sendAll(ctx: Life, as: number, steps: readonly Step[], nameOf: (id: number) => string): Promise<{ sent: number; failed: Failure | null; /** The last one got a 200 that says no: some of it can be on. */ some?: true }> {
    let sent = 0;
    for (const s of steps) {
      assertAllowedStep(s);
      const r = await net.write(sent ? ALWAYS : ctx, s.url, { as, method: s.method, body: s.body }); // until the first one goes out it can be stopped. Then the others follow: half an outfit is worse
      if (r.state !== "done") return { sent, failed: failure(r) };
      const no = refusal(s, r.value, nameOf);
      if (no) return { sent, failed: { state: "refused", why: no }, some: true };
      sent++;
    }
    return { sent, failed: null };
  }

  return {
    wornNow, readBack,
    /** What would happen. Changes nothing. */
    preview: make,
    /** `shown`: the preview the user agreed to. Without it, only for a change that is plain from the button itself (one item on or off). */
    change: (ctx: Life, as: number, edit: Edit, o: { shown?: Preview; label?: string; /** Asked last, right before the first request: false stops it. */ still?(): Promise<boolean> } = {}): Promise<Outcome> => turn(as, async (): Promise<Outcome> => {
      const no = await notThem(ctx, as);
      if (no) return refused(ctx, no);
      const p = await make(ctx, edit);
      if ("error" in p) return refused(ctx, p.error);
      if (o.shown && agreed(o.shown) !== agreed(p)) return { state: "changed", preview: o.shown.lines.join() === p.lines.join() ? { ...p, lines: describeDiff(p.diff, undefined, true) } : p };
      if (p.diff.noop) return { state: "done", look: p.cur };
      if (o.still && !await o.still().catch(() => false)) return refused(ctx, STOPPED);
      const names = new Map([...p.cur.assets, ...p.out.assets].map((a) => [a.id, a.name]));
      const { sent, failed, some } = await sendAll(ctx, as, stepsFor(p, o.label), (id) => names.get(id) ?? `#${id}`);
      const look = await readBack(ALWAYS, (l) => !!failed || !untaken(p, l).length);
      if (!failed) {
        const no = look ? untaken(p, look) : [];
        if (!look || !no.length) return { state: "done", look };
        const why = `Roblox said yes, but it did not take: ${no.join(", ")}.`;
        return diffLooks(p.cur, look).noop ? { state: "refused", why } : { state: "partly", why, look, before: p.cur, target: p.out };
      }
      const lost = failed.state === "unknown";
      // no answer, but all that was asked for shows: it worked
      if (lost && look && !untaken(p, look).length) return { state: "done", look };
      // a plain no to the first request changed nothing, whatever the look says
      if (sent || (look ? (lost || some) && !diffLooks(p.cur, look).noop : some)) return { state: "partly", why: lost ? look ? HALF : UNSEEN : failed.why, ...(lost && !look ? { unseen: true } : {}), look, before: p.cur, target: p.out };
      return lost ? { state: "unknown", why: failed.why, look } : { state: "refused", why: failed.why };
    }),
    /** One request that does not touch the worn look: emotes, thumbnail camera, saving an outfit. `build` reads fresh and may refuse. */
    send: (ctx: Life, as: number, build: () => Promise<Step | { error: string }>, nameOf: (id: number) => string = (id) => `#${id}`): Promise<{ state: "done" } | Failure> => turn(as, async () => {
      const no = await notThem(ctx, as);
      if (no) return refused(ctx, no);
      let step: Step | { error: string };
      try { step = await build(); } catch (e) { return refused(ctx, e instanceof UnreadableError ? e.message : "Roblox couldn't be asked what is saved now, so nothing was changed. Try again."); }
      if ("error" in step) return refused(ctx, step.error);
      return (await sendAll(ctx, as, [step], nameOf)).failed ?? { state: "done" } as const;
    }),
  };
}
export type Changer = ReturnType<typeof makeChanger>;
