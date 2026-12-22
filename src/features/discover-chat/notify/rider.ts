// Friend notifications on the once-a-minute presence check of `servers`: whom to ask about, and what to do with the answer.
// Always in the worker, so it only says when and for which keys; the work is in tick.ts and loads when friend notifications are on.
import type { Rider } from "../../servers/public";
import { K } from "./model";
import type { Job } from "./show";

/** `ask`: a new one for each round, with its own time limit. */
export const friendRider = (ask: () => Job["ask"]): Rider => ({
  keys: [K.extra, K.pins],
  wants: (get) => get("notify.friends") === true,
  ids: async (user, get) => (await import("./tick")).friendIds({ user, get }),
  handle: async ({ answer, ids, uid, now, get }) => (await import("./tick")).friends({ user: uid, now, get, ask: ask() }, answer, ids),
});
