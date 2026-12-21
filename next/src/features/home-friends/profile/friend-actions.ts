// CHANGES THE ACCOUNT, rules and requests of the two buttons on a profile. Nothing is sent unless Roblox's live status still allows it.
import { must } from "../data/outcome";
import { read, write, type Life } from "../../../core/net";
import { unfriend } from "../friends/unfriend";
import { cancelIfPending } from "./labels";
import { actionUrl, parseTrustStatus, runAction, statusUrl, type TrustAction, type TrustStatus } from "./trust-model";

const live = { private: true, fresh: true, retry: false } as const;
/** Withdraws the request you sent to `user`. "answered": it is not waiting any more, or that could not be read. Then nothing was sent. */
export const cancelRequest = (life: Life, me: number, user: number): Promise<"sent" | "answered"> => cancelIfPending(user,
  () => read(life, `https://friends.roblox.com/v1/users/${me}/friends/statuses?userIds=${user}`, { ...live, parse: (v) => v }),
  async () => must(await unfriend(life, me, user)));

/** Null: Roblox gave none of the five words we know. Rejects when it gave no answer. */
export const trustStatus = (life: Life, user: number): Promise<TrustStatus | null> => read(life, statusUrl(user), { ...live, parse: parseTrustStatus });
export const sendTrust = (life: Life, me: number, user: number, a: TrustAction): Promise<"sent" | "changed"> =>
  runAction(a, () => trustStatus(life, user), async () => must(await write(life, actionUrl(user, a), { as: me, method: "POST", body: {} })));
