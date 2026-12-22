// The two lists of private servers Roblox has: those of one game this account can see, and the account's own over all games.
import { pages, type ApiError, type Life } from "../../../core/net";
import { rows } from "../game/model.shared";
import { normalizePrivateRows, type PrivRow } from "./saved";

const API = "https://games.roblox.com/v1/";
/** Not a list: the read failed, which is not the same as "you have none". */
function parseRows(raw: unknown): { items: unknown[]; next: string | null } {
  const o = raw as { data?: unknown; nextPageCursor?: unknown } | null;
  if (!Array.isArray(o?.data)) throw new Error("Roblox did not send a list");
  return { items: o.data, next: typeof o.nextPageCursor === "string" && o.nextPageCursor ? o.nextPageCursor : null };
}
/** `complete` false: there may be more. `error`: why it stopped. */
type Got<T> = { rows: T[]; complete: boolean; error: ApiError | null };
const all = async <T>(life: Life, url: string, max: number, fresh: boolean, normal: (raw: unknown) => T[]): Promise<Got<T>> => {
  const got = await pages(life, (cursor) => `${API}${url}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { max, private: true, fresh, retry: false, parse: parseRows });
  return { rows: normal(got.items), complete: got.complete, error: got.error };
};
export const serversOf = (life: Life, placeId: number, fresh = false): Promise<Got<PrivRow>> => all(life, `games/${placeId}/private-servers?limit=100`, 5, fresh, normalizePrivateRows);

/** null: Roblox did not say. */
export type MyServer = { id: number; name: string; game: string; active: boolean | null; price: number | null };
/** Somebody else's servers are left out. */
export function normalizeMine(raw: unknown, me: number): MyServer[] {
  const out = new Map<number, MyServer>(), text = (v: unknown) => typeof v === "string" ? v.trim().slice(0, 80) : "";
  for (const o of rows(raw)) {
    const id = o["privateServerId"], price = o["priceInRobux"];
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0 || (o["ownerId"] ?? me) !== me) continue;
    out.set(id, { id, name: text(o["name"]) || `Private server ${id}`, game: text(o["universeName"]), active: typeof o["active"] === "boolean" ? o["active"] : null, price: typeof price === "number" && price >= 0 ? price : null });
  }
  return [...out.values()];
}
/** 25 is the most Roblox gives at once here. */
export const myServers = (life: Life, me: number): Promise<Got<MyServer>> => all(life, "private-servers/my-private-servers?privateServersTab=0&itemsPerPage=25", 20, true, (raw) => normalizeMine(raw, me));
