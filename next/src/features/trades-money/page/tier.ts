// Which Plus discount this viewer should see. Asks Roblox only when the answer depends on it.
import type { Ctx } from "../../../core";
import { hasPlus } from "../../../core/lookups";
import { needsPlusLookup, resolveTier, type Detected, type ShowFor, type Tier, type TierSetting } from "../money/plus";

export async function tierFor(ctx: Ctx, detected: Detected | null): Promise<Tier | null> {
  const setting = ctx.get("plus.tier") as TierSetting, showFor = ctx.get("plus.showFor") as ShowFor;
  if (setting === "off") return null;
  return resolveTier({ setting, showFor, detected, hasPlus: needsPlusLookup(setting, showFor) ? await hasPlus(ctx).catch(() => null) : null });
}
