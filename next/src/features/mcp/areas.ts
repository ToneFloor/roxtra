// Everything MCP takes from other areas, in one place. Only files that also work without a page may be named here.
import { paymentRecord } from "../catalog-buying/public";

export { accountsForMcp } from "../accounts/public";
export type { AccountsForMcp } from "../accounts/public";
export { paymentRecord };
/** The payment record and the readers of Roblox's price answers. It keeps nothing in variables. */
export type Payments = Awaited<ReturnType<typeof paymentRecord>>;
export type Job = NonNullable<Awaited<ReturnType<Payments["getJob"]>>>;
