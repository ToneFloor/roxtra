// CHANGES THE ACCOUNT: the only place that removes several friends. Called after the confirm window, with the ids it showed.
import { bulk, type BulkResult } from "../../../core/bulk";
import { write, type Life, type Outcome } from "../../../core/net";

/** Roblox's one call for "stop being friends". On somebody you only sent a request to, it takes the request back (Guess, as in 0.8.0). */
export const unfriend = (life: Life, me: number, user: number): Promise<Outcome<unknown>> => write(life, `https://friends.roblox.com/v1/users/${user}/unfriend`, { as: me, method: "POST", body: {} });

type Steps = { gap?: number; /** This person is really gone. */ gone(user: number): void; step?(done: number, total: number): void; wait?(seconds: number): void };
/** One at a time. Ends when `life` ends: whoever is not in the result was never sent. null: another run is still going. */
export const removeFriends = (life: Life, me: number, users: readonly number[], o: Steps): Promise<BulkResult<number>[] | null> => bulk(life, [...new Set(users)], (user) => unfriend(life, me, user), {
  as: me, gap: o.gap ?? 600, onWait: (s) => o.wait?.(s),
  onResult: ({ item, outcome }, done, total) => { if (outcome.state === "done") o.gone(item); o.step?.(done, total); },
});
