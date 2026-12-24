// Looks of anybody, read only.
import { getOutfit } from "../api/avatar.shared";
import { readAvatar, type Outfit } from "../look/read";
import { userAvatarUrl } from "../look/steps";
import type { Look } from "../look/types";
import { read, type Life } from "../net";
export const worn = (life: Life, userId: number, fresh = false): Promise<Look> => read(life, userAvatarUrl(userId), { parse: readAvatar, maxAge: 300_000, fresh });
export const outfit = (life: Life, outfitId: number, fresh = false): Promise<Outfit> => getOutfit(life, outfitId, fresh);
