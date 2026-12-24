// The theme pack the user wears. It only changes on top of the pack they were looking at: another tab may have changed it.
import { readKeys } from "../../../core";
import { update } from "../../../core/store";
import { isCurrent, PACK_CSS_KEY, PACK_KEY, storedCss, validatePack, type StoredCss, type ThemePack } from "./pack.shared";

export type Worn = { pack: ThemePack; source: string; allowCss: boolean; revision?: string };
/** Older saves have no revision, so their whole content stands for it. */
export const revision = (w: Worn | null): string => w?.revision ?? JSON.stringify(w);
export const wornFrom = (raw: unknown): Worn | null => { const w = raw as Worn | null | undefined; return w && typeof w === "object" && w.pack && typeof w.pack === "object" ? w : null; };
export const readWorn = async (): Promise<Worn | null> => wornFrom((await readKeys([PACK_KEY]))[PACK_KEY]);

/** Somebody else changed the pack meanwhile. `now` is what is worn. */
export class Changed extends Error { constructor(readonly now: Worn | null) { super("The active theme changed. Look at it and try again."); } }

/** Put `next` on, or take the pack off with null. Rejects without writing when the pack worn now isn't `seen`, or can't be read. */
export async function wear(seen: Worn | null, next: Worn | null): Promise<void> {
  const css = next && storedCss(next.pack, next.allowCss);
  let now: Worn | null = null;
  if (!await update([PACK_KEY, PACK_CSS_KEY], (have) => revision(now = wornFrom(have[PACK_KEY])) === revision(seen) ? { [PACK_KEY]: next, [PACK_CSS_KEY]: css } : null)) throw new Changed(now);
}

/** After an update the pack somebody wears is checked and turned into CSS again, once, so a new safety rule reaches it too. */
export async function renew(): Promise<void> {
  const worn = await readWorn(), { pack } = worn ? validatePack(worn.pack, { worn: true }) : { pack: null };
  if (!worn || !pack) return;
  const css = storedCss(pack, worn.allowCss === true);
  await update([PACK_KEY, PACK_CSS_KEY], (have) => {
    const old = have[PACK_CSS_KEY] as StoredCss | undefined;
    return typeof old?.css === "string" && !isCurrent(old.css) && revision(wornFrom(have[PACK_KEY])) === revision(worn) ? { [PACK_CSS_KEY]: css } : null;
  });
}
