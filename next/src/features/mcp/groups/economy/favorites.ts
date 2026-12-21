// roxtra_favorites.
import type { Fetch } from "../../worker/roblox";
import { type Obj, posInt } from "../../worker/value";
import { type Action, get, idOf, me, send, type Tools, wrong } from "../kit";

const GAMES = "https://games.roblox.com/v1/games";
async function item(p: Obj, f: Fetch): Promise<string> {
  const id = posInt(p.id); if (!id || (p.itemType !== "Asset" && p.itemType !== "Bundle")) return wrong("Give itemType (Asset or Bundle) and id.");
  return `https://catalog.roblox.com/v1/favorites/users/${await me(f)}/${p.itemType === "Bundle" ? "bundles" : "assets"}/${id}/favorite`;
}
const follow = async (p: Obj, f: Fetch): Promise<string> => { const u = idOf(p, "universeId"); return `https://followings.roblox.com/v1/users/${await me(f)}/universes/${u}`; };
const favorite = (isFavorited: boolean): Action => (p, f) => send(p, f, "POST", `${GAMES}/${idOf(p, "universeId")}/favorites`, { isFavorited });

export const favorites: Tools[string] = {
  item_get: async (p, f) => { const r = await get(await item(p, f), f); return { favorited: r !== null && r !== "" && r !== "null" }; },
  item_add: async (p, f) => send(p, f, "POST", await item(p, f)),
  item_remove: async (p, f) => send(p, f, "DELETE", await item(p, f)),
  game_get: (p, f) => get(`${GAMES}/${idOf(p, "universeId")}/favorites`, f),
  game_favorite: favorite(true), game_unfavorite: favorite(false),
  vote_get: (p, f) => get(`${GAMES}/${idOf(p, "universeId")}/votes/user`, f),
  vote(p, f) {
    const u = idOf(p, "universeId");
    return p.vote === null || typeof p.vote === "boolean" ? send(p, f, "PATCH", `${GAMES}/${u}/user-votes`, { vote: p.vote }) : wrong("vote must be true, false or null.");
  },
  follow_get: async (p, f) => get(`${await follow(p, f)}/status`, f),
  follow_game: async (p, f) => send(p, f, "POST", await follow(p, f)),
  unfollow_game: async (p, f) => send(p, f, "DELETE", await follow(p, f)),
};
