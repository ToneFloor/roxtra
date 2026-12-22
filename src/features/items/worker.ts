import { answer, readSettings, write, type WorkerModule } from "../../core/worker";
import { type FavoriteSaid, setFavorite } from "./create/messages";

export const worker: WorkerModule = {
  on: [answer(setFavorite, async ({ id, on, as }): Promise<FavoriteSaid> => {
    if (!(await readSettings()).get("item.storeFavorite")) return { state: "refused", why: "off" };
    const r = await write({ signal: AbortSignal.timeout(30_000) }, `https://catalog.roblox.com/v1/favorites/users/${as}/assets/${id}/favorite`, { as, method: on ? "POST" : "DELETE" });
    return r.state === "refused" ? { state: r.state, why: r.why } : { state: r.state };
  })],
};
