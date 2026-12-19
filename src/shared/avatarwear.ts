// Network half of the Avatar Studio writes, shared by the Studio panel (content/avatareditor.ts), the outfit rotator (content/outfitrotator.ts)
// and the outfit-per-game prompt (content/outfitpergame.ts). Every write goes through assertAllowedStep() first, so only the whitelisted
// avatar requests (src/shared/avatareditor.ts) can ever leave. Nothing here decides WHEN to write: each caller confirms with the user first.
import { freshViewerId, viewerId } from "./session";
import { ApiError, rbx } from "./api";
import {
  AVATAR_URL, assertAllowedStep, diffLooks, errorText, lookFromAvatar, lookFromOutfit, outfitDetailsUrl, outfitNameOf, parseEmoteResult, parseWearResult, wearOutfitSteps,
  type Diff, type Look, type Step,
} from "./avatareditor";
import { parseThumbResult } from "./thumbcam";

const isThumbStep = (s: Step) => ((s.body as { updateTypes?: unknown[] } | null)?.updateTypes ?? []).includes("UpdateThumbnailCustomizations");

export const errMsg = (e: unknown): string =>
  e instanceof ApiError ? errorText(e.body, e.status === 429 ? "Rate limited by Roblox, try again in a minute." : e.message) : e instanceof Error ? e.message : String(e);

/** Send the steps in order; stop at the first request that fails. Refused items are only reported: the next step still runs. set-wearing-assets and the v4 emote PATCH can answer 200 and still refuse items, so their bodies are read. */
export async function runSteps(steps: Step[], nameOf: (id: number) => string): Promise<{ ok: boolean; report: { ok: boolean; text: string }[] }> {
  const report: { ok: boolean; text: string }[] = [];
  const expectedViewer = await viewerId();
  let ok = true;
  for (const s of steps) {
    assertAllowedStep(s);
    try {
      if (!expectedViewer || await freshViewerId() !== expectedViewer) throw new Error("Could not verify this account. Reload and try again.");
      const res = await rbx<unknown>(s.url, { expectedViewer, method: s.method, body: s.body, ttl: 0, retry429: false });
      if (s.url.endsWith("/set-wearing-assets")) {
        const w = parseWearResult(res);
        if (!w.ok) { ok = false; report.push({ ok: false, text: `${s.label}: Roblox did not wear ${w.invalid.map(nameOf).join(", ") || "some items"} (not owned, off sale or not wearable).` }); continue; }
      } else if (s.url.endsWith("/v4/avatar") && isThumbStep(s)) {
        const w = parseThumbResult(res);
        if (!w.ok) { ok = false; report.push({ ok: false, text: `${s.label}: Roblox did not accept it${w.errors.length ? ` (${w.errors.join("; ")})` : ""}.` }); continue; }
      } else if (s.url.endsWith("/v4/avatar")) {
        const w = parseEmoteResult(res);
        if (!w.ok) { ok = false; report.push({ ok: false, text: `${s.label}: Roblox did not accept ${w.invalid.map(nameOf).join(", ") || "the emote change"} (not owned or not an emote).` }); continue; }
      }
      report.push({ ok: true, text: `${s.label}: done` });
    } catch (e) { ok = false; report.push({ ok: false, text: `${s.label}: failed, ${errMsg(e)}` }); break; }
  }
  return { ok, report };
}

export type OutfitPlan = { id: number; name: string; cur: Look; out: Look; steps: Step[]; diff: Diff };
/** READ ONLY: fetch your avatar and one outfit fresh and work out the requests that would wear it. Sends nothing that changes the account. */
/** `omit`: item ids to leave out (deleted or moderated items, see brokenOutfit.ts); the rest of the outfit is worn as is. */
export async function planOutfit(id: number, omit?: ReadonlySet<number>): Promise<OutfitPlan> {
  const [rawAvatar, rawOutfit] = await Promise.all([
    rbx<unknown>(AVATAR_URL, { fresh: true, retry429: false }),
    rbx<unknown>(outfitDetailsUrl(id), { fresh: true, retry429: false }),
  ]);
  const cur = lookFromAvatar(rawAvatar), out = lookFromOutfit(rawOutfit);
  if (omit?.size) out.assets = out.assets.filter((a) => !omit.has(a.id));
  return { id, name: outfitNameOf(rawOutfit) ?? `Outfit ${id}`, cur, out, steps: wearOutfitSteps(cur, out), diff: diffLooks(cur, out) };
}
/** Wear a planned outfit (the caller has already been told to by the user). */
export const wearPlanned = (p: OutfitPlan) => runSteps(p.steps, (assetId) => p.out.assets.find((a) => a.id === assetId)?.name ?? `#${assetId}`);
/** READ ONLY, like planOutfit: read your avatar fresh and plan wearing a look built from it (Copy outfit: content/copyOutfit.ts).
 *  `make` gets your current look and returns the target; `extra` steps (e.g. Save as new outfit) run after the wear steps. */
export async function planLook(name: string, make: (cur: Look) => Look, extra: (out: Look) => Step[] = () => []): Promise<OutfitPlan> {
  const cur = lookFromAvatar(await rbx<unknown>(AVATAR_URL, { fresh: true, retry429: false }));
  const out = make(cur);
  return { id: 0, name, cur, out, steps: [...wearOutfitSteps(cur, out), ...extra(out)], diff: diffLooks(cur, out) };
}
