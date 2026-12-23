// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-87.js (reading the result).
// Reading Roblox's answer to a purchase. The rule: only a clear refusal is "nothing was bought". Everything else unclear is unknown.
import { row } from "./offer";
import type { Outcome } from "./types";

const str = (v: unknown): string => typeof v === "string" ? v : "";
const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const CHECK = "Check your inventory before you try again.";
type Said = { message: string; owned?: boolean; openPage?: boolean };
const CHANGED: Said = { message: "The price changed. Nothing was bought; hover the card and press Buy again to see the new price." };
const POOR: Said = { message: "You do not have enough Robux. Nothing was bought." };
const OWNED: Said = { message: "You already own this.", owned: true };
const FLOODED: Said = { message: "Roblox says you are buying too fast. Nothing was bought; wait a minute and try again." };
const SAID: Readonly<Record<string, Said>> = {
  InsufficientBalance: POOR, InsufficientFunds: POOR, PriceMismatch: CHANGED, PriceChanged: CHANGED, AlreadyOwned: OWNED, Flooded: FLOODED,
  QuantityExhausted: { message: "Sold out. Nothing was bought." },
  NotForSale: { message: "This item is off sale. Nothing was bought." },
  FaeRequired: { message: "Roblox asks for age verification for this item. Nothing was bought; buy it on its item page.", openPage: true },
  TwoStepVerificationRequired: { message: "Roblox asks for 2-Step Verification before this purchase. Nothing was bought; buy it on its item page.", openPage: true },
};
const known = (code: string): Said | null => Object.hasOwn(SAID, code) ? SAID[code]! : /already\s*own/i.test(code) ? OWNED : null;

/** No answer (0), a timeout, "still in progress" and server errors: it may have gone through. */
export const unclear = (status: number): boolean => status === 0 || status === 408 || status === 409 || status >= 500;
const noAnswer = (status: number): string => status === 0 || status === 408
  ? `No answer from Roblox, so the purchase may or may not have gone through. ${CHECK}`
  : `Roblox had an error (HTTP ${status}); the purchase may or may not have gone through. ${CHECK}`;

/** `status`: the HTTP status, 0 = no answer. `body`: the parsed JSON, if any. */
export function readOutcome(status: number, body: unknown): Outcome {
  if (unclear(status)) return { kind: "unknown", message: noAnswer(status) };
  if (status === 429) return { kind: "refused", code: "Flooded", ...FLOODED };
  if (status === 401) return { kind: "refused", code: "LoggedOut", message: "You are logged out of Roblox. Nothing was bought." };
  const b = row(body), wait = b?.["expirationTimeInMinutes"], inner = b?.["statusCode"], failed = num(inner) && inner >= 400;
  if (b && typeof b["failureReason"] === "string" && num(wait))
    return { kind: "refused", code: "EconomicRestriction", message: `Roblox is holding purchases on your account for about ${Math.max(1, Math.round(wait))} min. Nothing was bought.` };
  if (status >= 200 && status < 300 && b?.["purchased"] === true && !failed) return { kind: "bought", pending: b["pending"] === true };
  if (b?.["purchased"] === true) return { kind: "unknown", message: `Roblox's answer contradicts itself. ${CHECK}` };
  const codes = [b?.["errorMessage"], b?.["reason"], b?.["purchaseResult"]].map(str).filter((c) => c && c !== "Success"), code = codes.find(known) ?? codes[0] ?? "", said = known(code);
  if (said) return { kind: "refused", code, ...said };
  if (b?.["pending"] === true) return { kind: "unknown", message: `Roblox is still working on this purchase. ${CHECK}` };
  if (status === 403) return { kind: "refused", code: "Challenge", message: "Roblox wants to verify this purchase. Nothing was bought; buy it on its item page.", openPage: true };
  const errors = b?.["errors"], first = Array.isArray(errors) ? row(errors[0]) : null, words = str(first?.["userFacingMessage"]) || str(first?.["message"]) || str(b?.["errorMsg"]);
  if (b?.["purchased"] === false || status >= 400 || failed)
    return { kind: "refused", code: code || `HTTP ${status}`, message: `Roblox refused the purchase${words ? `: ${words.slice(0, 160)}` : code ? ` (${code})` : ""}. Nothing was bought.` };
  return { kind: "unknown", message: `Roblox's answer couldn't be read. ${CHECK}` };
}

/** For writes where the HTTP status is the answer (private servers): 2xx is done, 4xx refused, the rest unknown. Also a 2xx that is still pending:
 *  Roblox took it and it can go through later, so it is no "done" until a read shows it. */
export function plainAnswer(status: number, body: unknown): Outcome {
  if (status >= 200 && status < 300 && row(body)?.["pending"] === true) return { kind: "unknown", message: "Roblox is still working on this payment. Check before you try again." };
  if (status >= 200 && status < 300) return { kind: "bought", pending: false };
  if (unclear(status) || status < 400) return { kind: "unknown", message: "No clear answer from Roblox, so this may have worked. Check before you try again." };
  return { kind: "refused", ...refusal(status, body) };
}
function refusal(status: number, body: unknown): { code: string; message: string } {
  const errors = row(body)?.["errors"], first = Array.isArray(errors) ? row(errors[0]) : null, words = str(first?.["userFacingMessage"]) || str(first?.["message"]);
  return { code: status === 401 ? "LoggedOut" : status === 429 ? "Flooded" : status === 403 ? "Challenge" : `HTTP ${status}`,
    message: status === 401 ? "You are logged out of Roblox. Nothing was paid." : status === 429 ? "Roblox is limiting requests. Nothing was paid." : `Roblox refused${words ? `: ${words.slice(0, 160)}` : ""}. Nothing was paid.` };
}

/** The request never left: nothing was spent. Throw it from a `send` for that case only. */
export class NotSent extends Error { override name = "NotSentError"; }
