// Friend notifications on the once-a-minute presence check of `servers`: whom to ask about, and what to do with the answer.
// NOT CONNECTED YET: `rideAlong(friendRider(...))` belongs at the top level of ../worker.ts, but importing servers/public there fails the
// build, which also packs the page-only join behind it (docs/rewrite/areas/discover-chat.md, "Needs").
import type { Rider } from "../../servers/public";
import { K } from "./model";
import type { Job } from "./show";
import { friendIds, friends } from "./steps";

/** `ask`: a new one for each round, with its own time limit. */
export const friendRider = (ask: () => Job["ask"]): Rider => ({
  keys: [K.extra, K.pins],
  wants: (get) => get("notify.friends") === true,
  ids: (user, get) => friendIds({ user, get }),
  handle: ({ answer, ids, uid, now, get }) => friends({ user: uid, now, get, ask: ask() }, answer, ids),
});
