// Sending Robux: ask, look again, send once, and let Roblox's own history settle what stayed unclear. Every connection is passed in, so all of it runs in
// a test. The payment gate (catalog-buying) keeps the record: one unclear transfer stops every other one of this account, in any tab and after a reload.
import type { Gate, Payment } from "../../catalog-buying/public";
import type { Outcome } from "../net";
import { robux } from "../money/format";
import { amountOf, type Limits, type Sent } from "./limits";

export type Receiver = { id: number; name: string; displayName: string };
export type IO = {
  /** Who is signed in, the balance and the limits: asked from Roblox now. */
  viewer(): Promise<number | null>;
  balance(uid: number): Promise<number>;
  limits(): Promise<Limits>;
  /** Everything sent since then; rejects when that can't be read completely. */
  sent(uid: number, since: number): Promise<Sent[]>;
  confirm(amount: number, to: Receiver): Promise<boolean>;
  begin(to: number, as: number): Promise<Outcome<string>>;
  gate(): Promise<Gate>;
  url(transfer: string): string;
};
/** blocked: an earlier transfer is still unclear, nothing was sent now. */
export type Result = { state: "cancelled" | "done" | "refused" | "unknown" | "blocked"; text: string };

const NOTHING = "Nothing was sent.", CHALLENGE = `Roblox wants a security check for this. ${NOTHING} Send it in the Roblox app instead.`, SWITCHED = `Your Roblox account changed. ${NOTHING}`;
const WHY: Record<Extract<Outcome<unknown>, { state: "refused" }>["why"], string> = { cancelled: NOTHING, account: SWITCHED, unchecked: `Could not check who is signed in. ${NOTHING}`, rate: `Roblox asks you to wait a few minutes. ${NOTHING}`, challenge: CHALLENGE, answer: `Roblox did not allow it. ${NOTHING}` };
const obj = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null);

/** Roblox's answer to the second step. Only a clear yes is "sent" and only a clear no is "not sent". */
export function readAnswer(status: number, body: unknown): { kind: "bought"; pending: false } | { kind: "refused"; code: string; message: string } | { kind: "unknown"; message: string } {
  const b = obj(body), no = (code: string, message: string) => ({ kind: "refused" as const, code, message }), unclear = { kind: "unknown" as const, message: "" };
  if (status < 200 || (status >= 300 && status < 400) || status === 408 || status === 409 || status >= 500) return unclear;
  if (Array.isArray(b?.["ampRecourseActions"]) && b["ampRecourseActions"].includes("ParentConsentRecourse")) return no("Parent", `This needs a parent's permission. ${NOTHING} Ask for it in the Roblox app.`);
  const why = typeof b?.["failureReason"] === "string" && b["failureReason"] !== "None" ? b["failureReason"] : "";
  if (status < 300) return !b || b["pending"] === true || /pending|progress|unknown|timeout|internal/i.test(why) ? unclear : why ? no(why, `Roblox refused: ${String(b["errorMessage"] ?? why).slice(0, 160)}. ${NOTHING}`) : { kind: "bought", pending: false };
  const errors = b?.["errors"], first = Array.isArray(errors) ? obj(errors[0]) : null, words = String(first?.["userFacingMessage"] || first?.["message"] || "").slice(0, 160);
  return status === 401 ? no("LoggedOut", `You are logged out of Roblox. ${NOTHING}`) : status === 429 ? no("Flooded", WHY.rate) : status === 403 && (!words || /challenge|verif|security/i.test(words)) ? no("Challenge", CHALLENGE) : no(`HTTP ${status}`, `Roblox refused${words ? `: ${words}` : ""}. ${NOTHING}`);
}

/** How long Roblox's history may need to show a transfer. Before that, "not there" proves nothing. Also how far this computer's clock may be off. */
export const LAG = 15 * 60_000;
/** Is an earlier transfer still unclear? Roblox's history decides: there, it is done; still not there after a while, it never happened. null: nothing is in the way. */
export async function settle(io: IO, me: number): Promise<Result | null> {
  const gate = await io.gate(), p: Payment | null = await gate.open(me, "transfer", "robux");
  if (!p) return null;
  const what = `${p.price === null ? "Robux" : robux(p.price)} to ${p.name ?? "somebody"}`, list = await io.sent(me, p.at - LAG).catch(() => null);
  // the same amount to somebody else just before counts too: rather once too few than twice
  if (list?.some((s) => s.amount === p.price)) { await gate.proven(me, p); return { state: "done", text: `Roblox's history has a transfer of that amount, so ${what} counts as sent.` }; }
  if (list && Date.now() - p.at > LAG) { await gate.disproven(me, p); return await gate.open(me, "transfer", "robux") ? { state: "blocked", text: `The transfer of ${what} is still on its way. Look again in a minute.` } : null; }
  return { state: "blocked", text: `No clear answer about ${what}: it may have been sent. ${list ? "Roblox's history does not show it yet" : "Roblox's history could not be read"}, so nothing more can be sent now. Look again${list ? " in a few minutes" : ""}.` };
}

/** `typed`: what the amount field says at this moment. */
export async function transfer(io: IO, me: number, to: Receiver, typed: () => string): Promise<Result> {
  const end = (state: Result["state"], text: string): Result => ({ state, text }), text = typed(), amount = amountOf(text), who = `@${to.name}`;
  if (amount === null) return end("refused", "Type a whole number of Robux, without dots or commas.");
  if (me === to.id) return end("refused", "This is you.");
  const since = Date.now(); // before the first look: what another tab sends after this stops this one
  /** null: fine. */
  const wrong = async (): Promise<Result | null> => {
    const [now, cash, max] = await Promise.all([io.viewer().catch(() => null), io.balance(me).catch(() => null), io.limits().catch(() => null)]);
    if (now !== me) return end("refused", now ? SWITCHED : WHY.unchecked);
    if (cash === null) return end("refused", `Could not read your Robux. ${NOTHING}`);
    if (cash < amount) return end("refused", `You don't have ${robux(amount)}. ${NOTHING}`);
    return max?.once && amount > max.once ? end("refused", `Roblox allows ${robux(max.once)} at a time. ${NOTHING}`) : null;
  };
  let tried = false;
  try {
    const no = await settle(io, me) ?? await wrong();
    if (no) return no;
    if (!await io.confirm(amount, to)) return end("cancelled", "");
    if (typed() !== text) return end("refused", `The amount changed while the question was open. ${NOTHING}`);
    const late = await wrong(); // the question may have been open for an hour
    if (late) return late;
    const first = await io.begin(to.id, me);
    if (first.state !== "done") return end("refused", first.state === "refused" ? WHY[first.why] : `Roblox did not answer. ${NOTHING}`);
    const gate = await io.gate();
    tried = true;
    const r = await gate.pay({ viewer: me, kind: "transfer", target: "robux", name: who, price: amount, since, ids: { name: who }, answer: readAnswer, request: () => ({ url: io.url(first.value), body: { robuxAmount: amount }, collectible: false }) });
    if (r.kind === "bought") return end("done", `Sent ${robux(amount)} to ${who}.`);
    if (r.kind === "refused") return end("refused", r.code === "Account" ? SWITCHED : r.code === "Paid" ? `Another tab sent Robux a moment ago. ${NOTHING} Look at your balance first.` : ["Stopped", "NotSent", "Unreadable", "Ids"].includes(r.code) ? NOTHING : r.message);
    if (r.kind === "open") return await settle(io, me) ?? end("refused", `An earlier transfer was unclear until now. ${NOTHING} Try again.`);
  } catch { if (!tried) return end("refused", `Could not check your earlier transfers. ${NOTHING}`); }
  const left = await settle(io, me).catch(() => end("unknown", `No clear answer from Roblox. Look at your transactions before you send again.`));
  return left ? left.state === "blocked" ? { ...left, state: "unknown" } : left : end("refused", `Could not send it. ${NOTHING}`);
}
