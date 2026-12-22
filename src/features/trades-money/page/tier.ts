// Which Plus discount this viewer should see. Asks Roblox only when the answer depends on it.
import type { Ctx } from "../../../core";
import { hasPlus } from "../../../core/lookups";
import { needsPlusLookup, resolveTier, type Detected, type ShowFor, type Tier, type TierSetting } from "../money/plus";
import { whoIs } from "../net";

const KEEP = 600_000, KEY = "rx.plus.";
/** The answer kept in this tab for ten minutes, per account, so that a walk along items asks once. Roblox's scripts can write here too. */
async function keptPlus(ctx: Ctx): Promise<boolean | null> {
  const uid = await whoIs(ctx);
  if (!uid) return null;
  try { const v = JSON.parse(sessionStorage.getItem(KEY + uid) ?? "null") as { has?: unknown; t?: unknown } | null, age = Date.now() - Number(v?.t); if (typeof v?.has === "boolean" && age >= 0 && age < KEEP) return v.has; } catch { /* not ours: ask */ }
  const has = await hasPlus(ctx);
  if (has !== null) try { sessionStorage.setItem(KEY + uid, JSON.stringify({ has, t: Date.now() })); } catch { /* full or blocked */ }
  return has;
}

/** `looking`: only for a price that is shown on the page; rejects when Roblox did not say who has Plus and it matters. A purchase leaves it out: never the
 *  copy in the tab, and null for no answer. */
export async function tierFor(ctx: Ctx, detected: Detected | null, looking = false): Promise<Tier | null> {
  const setting = ctx.get("plus.tier") as TierSetting, showFor = ctx.get("plus.showFor") as ShowFor;
  if (setting === "off") return null;
  const has = needsPlusLookup(setting, showFor) ? await (looking ? keptPlus : hasPlus)(ctx).catch(() => null) : null;
  if (looking && has === null && showFor !== "always" && await whoIs(ctx)) throw new Error("Roblox did not say who has Plus");
  return resolveTier({ setting, showFor, detected, hasPlus: has });
}
