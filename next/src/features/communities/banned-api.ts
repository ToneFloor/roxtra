// What Roblox still tells about a banned account. All public, all reads. In its own file because the error page needs only the first one.
import { read, type Life } from "../../core/net";
import { friendRows, gameCards, groupRows, parseAccount, type Account, type Friend, type GameCard, type Group } from "./banned";
import { count, listed, obj, str } from "./parse";

const MINUTE = 60_000;
export const account = (life: Life, id: number): Promise<Account> => read(life, `https://users.roblox.com/v1/users/${id}`, { maxAge: 5 * MINUTE, parse: (r) => { const u = parseAccount(r, id); if (!u) throw new Error("Not that account"); return u; } });
export const friends = (life: Life, id: number): Promise<Friend[]> => read(life, `https://friends.roblox.com/v1/users/${id}/friends`, { maxAge: 5 * MINUTE, retry: false, parse: (r) => friendRows(listed(r)) });
/** How many, also when the list itself is not shared. null: not told. */
export const friendCount = (life: Life, id: number): Promise<number | null> => read(life, `https://friends.roblox.com/v1/users/${id}/friends/count`, { maxAge: MINUTE, retry: false, parse: (r) => count(obj(r)["count"]) }).catch(() => null);
export const groups = (life: Life, id: number): Promise<Group[]> => read(life, `https://groups.roblox.com/v1/users/${id}/groups/roles?includeLocked=true`, { maxAge: 5 * MINUTE, retry: false, parse: (r) => groupRows(listed(r)) });
/** The first 50. `more`: there are more. */
export const games = (life: Life, id: number): Promise<{ list: GameCard[]; more: boolean }> => read(life, `https://games.roblox.com/v2/users/${id}/games?accessFilter=Public&limit=50`, { maxAge: 5 * MINUTE, retry: false, parse: (r) => ({ list: gameCards(listed(r)), more: !!str(obj(r)["nextPageCursor"]) }) });
