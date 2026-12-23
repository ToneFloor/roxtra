// Small helpers around core/net.
import type { Outcome } from "../../core/net";

/** The answer or an error, for a parser that says null when it does not understand. */
export const must = <T>(v: T | null, what: string): T => { if (v === null) throw new Error(`${what}: not the expected answer`); return v; };

type Bad = Exclude<Outcome<unknown>, { state: "done" }>;
const WHY = { cancelled: "Stopped", account: "Another account is logged in now. Reload the page.", unchecked: "Couldn't check who is logged in. Try again.", rate: "Roblox is limiting requests. Try again in a minute.", challenge: "Roblox wants a security check first", answer: "Roblox refused it" } as const;
export class NotDone extends Error { constructor(readonly outcome: Bad) { super(outcome.state === "unknown" ? "No clear answer from Roblox" : WHY[outcome.why]); } }
/** What write() did, as a value or an error. */
export async function done<T>(sent: Promise<Outcome<T>>): Promise<T> { const o = await sent; if (o.state === "done") return o.value; throw new NotDone(o); }
/** After this error nobody knows whether Roblox did it. Never send it again by yourself. */
export const mayHaveWorked = (e: unknown): boolean => !(e instanceof NotDone) || e.outcome.state === "unknown";
