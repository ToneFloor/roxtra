// Which Plus discount this viewer should see. Asks Roblox only when the answer depends on it.
import type { Ctx } from "../../../core";
import { hasPlus } from "../../../core/lookups";
import { outdated } from "../../../core/net";
import { resolveTier, type ShowFor, type Tier, type TierSetting } from "../money/plus";
import { whoIs } from "../net";

const KEEP = 600_000, KEY = "rx.plus.";
/** The answer kept in this tab for ten minutes or until F5, per account, so that a walk along items asks once. Roblox's scripts can write here too. `sure`: an old "no" does not count, Plus may have been bought since. */
async function keptPlus(ctx: Ctx, sure: boolean): Promise<boolean | null> {
  const uid = await whoIs(ctx);
  if (!uid) return null;
  try { const v = JSON.parse(sessionStorage.getItem(KEY + uid) ?? "null") as { has?: unknown; t?: unknown } | null, age = Date.now() - Number(v?.t); if (typeof v?.has === "boolean" && (v.has || !sure) && age >= 0 && age < KEEP && !outdated(Number(v.t))) return v.has; } catch { /* not ours: ask */ }
  const has = await hasPlus(ctx);
  if (has !== null) try { sessionStorage.setItem(KEY + uid, JSON.stringify({ has, t: Date.now() })); } catch { /* full or blocked */ }
  return has;
}

/** A member's prices have the discount already, so who has Plus is always asked: a guess would take it off twice. `looking`: only for a price that is shown
 *  on the page; rejects when Roblox did not say. A purchase leaves it out: never the copy in the tab, null for no answer, and no question where only members
 *  see prices with Plus: theirs is the price in the window. */
export async function tierFor(ctx: Ctx, looking = false): Promise<Tier | null> {
  const setting = ctx.get("plus.tier") as TierSetting, showFor = ctx.get("plus.showFor") as ShowFor;
  if (setting === "off" || !looking && showFor !== "always") return null;
  const has = await (looking ? keptPlus(ctx, showFor === "always") : hasPlus(ctx)).catch(() => null);
  if (has !== null || !await whoIs(ctx)) return resolveTier({ setting, showFor, hasPlus: has });
  if (looking) throw new Error("Roblox did not say who has Plus");
  return null;
}
