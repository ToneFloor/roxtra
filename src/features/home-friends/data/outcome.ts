// What to say after a change to the account. Core never repeats a request that may have worked, and neither do we.
import type { Outcome } from "../../../core/net";

type Refusal = Extract<Outcome<unknown>, { state: "refused" }>["why"];
const WHY: Readonly<Record<Refusal, string>> = {
  account: "Another account is logged in now. Reload the page.", unchecked: "Couldn't check who is logged in. Try again.", rate: "Roblox is limiting requests. Try again in a moment.",
  challenge: "Roblox wants a security check first. Do it on Roblox's own page.", cancelled: "Stopped before it was sent.", answer: "Roblox said no.",
};
/** A change that is not certain to have worked. */
export class NotDone extends Error {
  override name = "NotDone";
  constructor(readonly outcome: Exclude<Outcome<unknown>, { state: "done" }>) { super(outcome.state === "unknown" ? "This may have worked, Roblox did not answer." : WHY[outcome.why]); }
  /** Nobody knows. Look first, never send it again by yourself. */
  get unclear(): boolean { return this.outcome.state === "unknown"; }
}
export function must<T>(o: Outcome<T>): T { if (o.state !== "done") throw new NotDone(o); return o.value; }
