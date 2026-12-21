// The theme pack the user wears. One change at a time, and only on top of the pack they were looking at: another tab may have changed it.
import { PACK_CSS_KEY, PACK_KEY, storedCss, type ThemePack } from "./pack.shared";

export type Worn = { pack: ThemePack; source: string; allowCss: boolean; revision?: string };
/** Older saves have no revision, so their whole content stands for it. */
export const revision = (w: Worn | null): string => w?.revision ?? JSON.stringify(w);
export const wornFrom = (raw: unknown): Worn | null => { const w = raw as Worn | null | undefined; return w && typeof w === "object" && w.pack && typeof w.pack === "object" ? w : null; };
export const readWorn = async (): Promise<Worn | null> => wornFrom((await chrome.storage.local.get(PACK_KEY))[PACK_KEY]);

/** Somebody else changed the pack meanwhile. `now` is what is worn. */
export class Changed extends Error { constructor(readonly now: Worn | null) { super("The active theme changed. Look at it and try again."); } }

/** Put `next` on, or take the pack off with null. Rejects without writing when the pack worn now isn't `seen`, or can't be read. */
export const wear = (seen: Worn | null, next: Worn | null): Promise<void> => navigator.locks.request(PACK_KEY, async () => {
  const now = await readWorn();
  if (revision(now) !== revision(seen)) throw new Changed(now);
  if (next) await chrome.storage.local.set({ [PACK_CSS_KEY]: storedCss(next.pack, next.allowCss), [PACK_KEY]: next });
  else await chrome.storage.local.remove([PACK_CSS_KEY, PACK_KEY]);
});
