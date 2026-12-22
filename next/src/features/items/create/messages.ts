import { message } from "../../../core/messages";
import type { Outcome } from "../../../core/net";
import { posId } from "../parse.shared";

export type Favorite = { readonly id: number; readonly on: boolean; /** The account that saw the question. */ readonly as: number };
export type FavoriteSaid = { readonly state: "done" | "unknown" } | { readonly state: "refused"; readonly why: Extract<Outcome<unknown>, { state: "refused" }>["why"] | "off" };
/** Only our script in a create.roblox.com tab. The worker sends the request, because that site gets no token for catalog.roblox.com. */
export const setFavorite = message<Favorite, FavoriteSaid>("rx-create-favorite", {
  from: (s) => !!s.tab && s.frameId === 0 && !!s.url?.startsWith("https://create.roblox.com/"),
  input: (v) => { const o = (v ?? {}) as Record<string, unknown>, id = posId(o["id"]), as = posId(o["as"]); return id && as && typeof o["on"] === "boolean" ? { id, on: o["on"], as } : null; },
  limit: [3, 2_000],
});
