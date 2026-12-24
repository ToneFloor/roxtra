// Reads Roblox's answer to a payment. Only a clear refusal may say that nothing was bought; whatever is not clear is "unknown" and blocks a repeat.
import { row } from "./offer";
import type { Outcome } from "./types";

type Refused = Extract<Outcome, { kind: "refused" }>;
/** The request never left, so nothing was spent. A sender throws it for that case only. `switched`: because another account, or nobody, is logged in now. */
export class NotSent extends Error { override name = "NotSentError"; constructor(message: string, readonly switched = false) { super(message); } }

const NOTHING = "Nothing was bought.", UNPAID = "Nothing was paid.";
const POOR = `You don't have enough Robux. ${NOTHING}`, PRICE = `The price changed. ${NOTHING} Press Buy again to see the new one.`;
/** Roblox's own words for a no. */
const KNOWN = new Map<string, Omit<Refused, "kind" | "code">>([
  ["InsufficientBalance", { message: POOR }], ["InsufficientFunds", { message: POOR }],
  ["PriceMismatch", { message: PRICE }], ["PriceChanged", { message: PRICE }],
  ["AlreadyOwned", { message: "This one is yours already.", owned: true }],
  ["Flooded", { message: `Too many requests to Roblox. ${NOTHING} Wait a little, then try again.` }],
  ["QuantityExhausted", { message: `It is sold out. ${NOTHING}` }],
  ["NotForSale", { message: `It is not for sale right now. ${NOTHING}` }],
  ["FaeRequired", { message: `Roblox wants an age check first. ${NOTHING} Buy it on the item's page.`, openPage: true }],
  ["TwoStepVerificationRequired", { message: `Roblox wants a 2-step check first. ${NOTHING} Buy it on the item's page.`, openPage: true }],
]);
const no = (code: string, more = KNOWN.get(code)!): Refused => ({ kind: "refused", code, ...more });
const UNKNOWN: Outcome = { kind: "unknown", message: "No clear answer from Roblox, so the purchase may have worked. Check your inventory before you try again." };
const UNSURE: Outcome = { kind: "unknown", message: "No clear answer from Roblox, so this may have worked. Check it before you try again." };

/** The status alone means that it may have gone through. 409: Roblox is still busy with the same request. */
export const unclear = (status: number): boolean => status === 0 || status === 408 || status === 409 || status >= 500;
const fine = (status: number): boolean => status >= 200 && status < 300;

const LONGEST = 160; // about three lines in a toast
/** Roblox's texts in a body: short words for a reason, and sentences, the best one first. */
function said(body: unknown): { words: string[]; sentences: string[] } {
  const b = row(body), errors = b?.["errors"], first = row(Array.isArray(errors) ? errors[0] : null), texts = (...v: unknown[]) => v.filter((t): t is string => typeof t === "string" && !!t.trim());
  return { words: texts(b?.["errorMessage"], b?.["reason"], b?.["purchaseResult"]).filter((t) => t !== "Success"), sentences: texts(first?.["userFacingMessage"], first?.["message"], b?.["errorMsg"]) };
}
function quote(t: string, end: string): string {
  const all = [...t], s = all.length > LONGEST ? `${all.slice(0, LONGEST - 1).join("")}…` : t;
  return `Roblox says: ${s}${/[.!?…]\s*$/.test(s) ? "" : "."} ${end}`;
}

/** The answer of the marketplace and of the older products address. `status` 0: no answer came. Roblox says no with a 200 too. */
export function readOutcome(status: number, body: unknown): Outcome {
  if (unclear(status)) return UNKNOWN;
  const b = row(body), code = b?.["statusCode"], inner = typeof code === "number" ? code : 0, minutes = b?.["expirationTimeInMinutes"];
  const held = typeof b?.["failureReason"] === "string" && typeof minutes === "number";
  if (b?.["purchased"] === true) return !fine(status) || inner >= 400 || held ? UNKNOWN : { kind: "bought", pending: b["pending"] === true }; // bought and failed at once: nobody knows
  if (status === 429) return no("Flooded");
  if (status === 401) return no("LoggedOut", { message: `You are logged out of Roblox. ${NOTHING}` });
  if (inner && unclear(inner) && b?.["purchased"] !== false) return UNKNOWN; // a server error is no refusal, whatever stands next to it
  if (held) { const n = Math.max(1, Math.ceil(minutes)); return no("EconomicRestriction", { message: `Roblox put a hold on your account's purchases for ${n} ${n === 1 ? "minute" : "minutes"}. ${NOTHING}` }); }
  const { words, sentences } = said(body);
  for (const t of words) { // never the sentences, and only at the start: "the seller already owns this copy" says nothing about the user
    const known = /^\s*(you\s+)?already\s*own/i.test(t) ? "AlreadyOwned" : t.trim(); if (KNOWN.has(known)) return no(known);
  }
  if (b?.["pending"] === true) return UNKNOWN;
  if (status === 403) return no("Challenge", { message: `Roblox wants to verify you first. ${NOTHING} Buy it on the item's page.`, openPage: true });
  if (b?.["purchased"] !== false && !(status >= 400) && !(inner >= 400)) return UNKNOWN;
  const word = words[0], text = sentences[0] ?? word;
  return no(word ?? `HTTP ${inner >= 400 ? inner : status}`, { message: text ? quote(text, NOTHING) : `Roblox refused the purchase. ${NOTHING}` });
}

/** For payments where the HTTP status is the answer (private servers). */
export function plainAnswer(status: number, body: unknown): Outcome {
  if (fine(status)) return row(body)?.["pending"] === true ? UNSURE : { kind: "bought", pending: false }; // taken, but it may go through later: only a read can close it
  if (unclear(status) || !(status >= 400)) return UNSURE;
  if (status === 401) return no("LoggedOut", { message: `You are logged out of Roblox. ${UNPAID}` });
  if (status === 429) return no("Flooded", { message: `Too many requests to Roblox. ${UNPAID} Wait a little, then try again.` });
  const text = said(body).sentences[0];
  return no(status === 403 ? "Challenge" : `HTTP ${status}`, { message: text ? quote(text, UNPAID) : status === 403 ? `Roblox wants to verify you first. ${UNPAID}` : `Roblox refused this. ${UNPAID}` });
}
