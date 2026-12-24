// Sending Robux: ask, look again, send once, and let Roblox's own history settle what stayed unclear. Every connection is passed in, so all of it runs in
// a test. The payment gate (catalog-buying) keeps the record: one unclear transfer stops every other one of this account, in any tab and after a reload.
import { robux } from "../../../core/format";
import type { Gate, Payment } from "../../catalog-buying/public";
import type { Outcome } from "../net";
import { amountOf, type Limits, type Sent } from "./limits";

export type Receiver = { id: number; name: string; displayName: string };
export type IO = {
  /** Who is signed in, the balance and the limits: asked from Roblox now. */
  viewer(): Promise<number | null | undefined>;
  balance(uid: number): Promise<number>;
  limits(): Promise<Limits>;
  /** Everything sent since then; rejects when that can't be read completely. */
  sent(uid: number, since: number): Promise<Sent[]>;
  confirm(amount: number, to: Receiver): Promise<boolean>;
  /** "It was not sent": the user looked, and takes the risk of paying twice. */
  confirmLost(p: Payment): Promise<boolean>;
  begin(to: number, as: number): Promise<Outcome<string>>;
  gate(): Promise<Gate>;
  url(transfer: string): string;
};
/** blocked: an earlier transfer is still unclear, nothing was sent now. `lost`: that one, once only the user can say that it never went.
 *  `about`: the words in `text` that say which earlier transfer it is. They show without being asked for, so streamer mode hides them.
 *  `amount`: `text` is about the amount that was typed. */
export type Result = { state: "cancelled" | "done" | "refused" | "unknown" | "blocked"; text: string; lost?: Payment; about?: string; amount?: true };

const NOTHING = "Nothing was sent.", CHALLENGE = `Roblox wants a security check for this. ${NOTHING} Send it in the Roblox app instead.`, SWITCHED = `You are no longer logged in to the same Roblox account. ${NOTHING}`;
const WHY: Record<Extract<Outcome<unknown>, { state: "refused" }>["why"], string> = { cancelled: NOTHING, account: SWITCHED, unchecked: `Couldn't check who is logged in. ${NOTHING}`, rate: `Roblox is limiting requests. Try again in a minute. ${NOTHING}`, challenge: CHALLENGE, answer: `Roblox did not allow it. ${NOTHING}` };
const obj = (v: unknown): Record<string, unknown> | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : null);

/** Roblox's answer to the second step. Only a clear yes is "sent" and only a clear no is "not sent". */
export function readAnswer(status: number, body: unknown): { kind: "bought"; pending: false } | { kind: "refused"; code: string; message: string } | { kind: "unknown"; message: string } {
  const b = obj(body), no = (code: string, message: string) => ({ kind: "refused" as const, code, message }), unclear = { kind: "unknown" as const, message: "" };
  if (status < 200 || (status >= 300 && status < 400) || status === 408 || status === 409 || status >= 500) return unclear;
  if (Array.isArray(b?.["ampRecourseActions"]) && b["ampRecourseActions"].includes("ParentConsentRecourse")) return no("Parent", `This needs a parent's permission. ${NOTHING} Ask for it in the Roblox app.`);
  const why = typeof b?.["failureReason"] === "string" && b["failureReason"] !== "None" ? b["failureReason"] : "";
  if (status < 300) return !b || b["pending"] === true || /pending|progress|unknown|timeout|internal/i.test(why) ? unclear : why ? no(why, `Roblox refused: ${String(b["errorMessage"] ?? why).slice(0, 160)}. ${NOTHING}`) : b["success"] === false || (Array.isArray(b["errors"]) && b["errors"].length > 0) ? unclear : { kind: "bought", pending: false };
  const errors = b?.["errors"], first = Array.isArray(errors) ? obj(errors[0]) : null, words = String(first?.["userFacingMessage"] || first?.["message"] || "").slice(0, 160);
  return status === 401 ? no("LoggedOut", `You are logged out of Roblox. ${NOTHING}`) : status === 429 ? no("Flooded", WHY.rate) : status === 403 && (!words || /challenge|verif|security/i.test(words)) ? no("Challenge", CHALLENGE) : no(`HTTP ${status}`, `Roblox refused${words ? `: ${words}` : ""}. ${NOTHING}`);
}

/** How long Roblox's history may need to show a transfer. Before that, "not there" says nothing at all. */
export const LAG = 15 * 60_000;
/** How far back from our own time to look for one: far more than a wrong clock on this computer. Only the id counts, so more rows do no harm. */
const BACK = 86_400_000;
const what = (p: Payment) => `${p.price === null ? "Robux" : robux(p.price)} to ${p.name ?? "somebody"}`;
/** Is an earlier transfer still unclear? Only a row with its own id in Roblox's history says that it was sent. No row never says that it was not, however
 *  old it is: then the user may say so (`unsent`). null: nothing is in the way. */
export async function settle(io: IO, me: number): Promise<Result | null> {
  const gate = await io.gate(), p = await gate.open(me, "transfer", "robux");
  if (!p) return null;
  const old = Date.now() - p.at > LAG, list = await io.sent(me, p.at - BACK).catch(() => null); // its age before the read: a slow answer is no older history
  if (p.transfer && list?.some((s) => s.id === p.transfer)) { await gate.proven(me, p); return { state: "done", text: `Roblox's history shows it: ${what(p)} was sent.`, about: what(p) }; }
  const why = !list ? "Roblox's history couldn't be read, so nothing more can be sent now. Check again." : old ? "Roblox's history does not show it. Look at your Robux transactions. If it is not there either, press \"It was not sent\"."
    : "Roblox's history does not show it yet, so nothing more can be sent now. Check again in a few minutes.";
  return { state: "blocked", text: `No clear answer about ${what(p)}: it may have been sent. ${why}`, about: what(p), ...(list && old ? { lost: p } : {}) };
}
/** The user says that the unclear transfer never went. Looked at before and after the question; sends nothing. null: free to send again. */
export async function unsent(io: IO, me: number): Promise<Result | null> {
  const was = await settle(io, me);
  if (!was?.lost || !await io.confirmLost(was.lost)) return was;
  const now = await settle(io, me);
  if (now?.lost?.id !== was.lost.id) return now;
  await (await io.gate()).disproven(me, was.lost);
  return settle(io, me); // the record says no while another tab still waits for its answer
}

/** `typed`: what the amount field says at this moment. */
export async function transfer(io: IO, me: number, to: Receiver, typed: () => string): Promise<Result> {
  const end = (state: Result["state"], text: string): Result => ({ state, text }), bad = (text: string): Result => ({ ...end("refused", text), amount: true }), text = typed(), amount = amountOf(text), who = `@${to.name}`;
  if (amount === null) return bad("Type a whole number of Robux, without dots or commas.");
  const about = `${robux(amount)} to ${who}`, sent = (): Result => ({ ...end("done", `Sent ${about}.`), about });
  if (me === to.id) return end("refused", "This is you.");
  const since = Date.now(); // before the first look: what another tab sends after this stops this one
  /** null: fine. */
  const wrong = async (): Promise<Result | null> => {
    const [now, cash, max] = await Promise.all([io.viewer().catch(() => undefined), io.balance(me).catch(() => null), io.limits().catch(() => null)]);
    if (now !== me) return end("refused", now === undefined ? WHY.unchecked : SWITCHED);
    if (cash === null) return end("refused", `Couldn't read your Robux. ${NOTHING}`);
    if (cash < amount) return bad(`You don't have ${robux(amount)}. ${NOTHING}`);
    for (const [most, per] of max ? [[max.once, "at a time"], [max.daily, "in 24 hours"], [max.monthly, "in 30 days"]] as const : []) if (most !== null && amount > most) return bad(`Roblox allows ${robux(most)} ${per}. ${NOTHING}`);
    return null;
  };
  let tried = "";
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
    tried = first.value;
    const r = await gate.pay({ viewer: me, kind: "transfer", target: "robux", name: who, price: amount, since, ids: { name: who, transfer: first.value }, answer: readAnswer, request: () => ({ url: io.url(first.value), body: { robuxAmount: amount }, collectible: false }) });
    if (r.kind === "bought") return sent();
    if (r.kind === "refused") return end("refused", r.code === "Account" ? SWITCHED : r.code === "Unchecked" ? WHY.unchecked : r.code === "Paid" ? `Another tab sent Robux a moment ago. ${NOTHING} Look at your balance first.` : r.code === "NotSent" ? `It couldn't be started. ${NOTHING}` : ["Stopped", "Unreadable", "Ids"].includes(r.code) ? NOTHING : r.message);
    if (r.kind === "open") return await settle(io, me) ?? end("refused", `An earlier transfer was unclear until now. ${NOTHING} Try again.`);
  } catch { if (!tried) return end("refused", `Couldn't check your earlier transfers. ${NOTHING}`); }
  const unclear = end("unknown", "No clear answer from Roblox. Look at your transactions before you send again."), left = await settle(io, me).catch(() => unclear);
  if (left) return left.state === "blocked" ? { ...left, state: "unknown" } : left;
  // closed meanwhile, by another tab: that can mean paid, so only the history may say how it ended
  return (await io.sent(me, since - BACK).catch(() => null))?.some((s) => s.id === tried) ? sent() : unclear;
}
