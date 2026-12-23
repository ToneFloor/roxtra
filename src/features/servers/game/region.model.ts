// Server region without page or requests: reading a join answer, what is remembered of it, and how often ROXTRA may ask.
// The question is "can this account join server X", the one the Play button asks first. The answer names the data centre. It also holds a join
// ticket: that is never kept, shown or used. Nothing is ever launched from here.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-210.js (body ~8190, status and queue ~9819-9860), src/main-1.js 56983-57052 (the answer), 174601 (22 = queue).
import { isFull, isServerId, type Srv } from "./model.shared";
import { findPlace, viewPlace, type Place, type RegionView } from "./regionTable";

export const joinProbeBody = (placeId: number, serverId: string) => ({ placeId, gameId: serverId });
export const STATUS_PRIVATE = 12;
export const REGION_BATCH_CAP = 10, REGION_BATCH_PAUSE_MS = 1500, REGION_AUTO_CAP = 12, REGION_AUTO_MISS_LIMIT = 3, REGION_KEY = "rx.servers.region", REGION_STORE_CAP = 300;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => v && typeof v === "object" ? v as Obj : {}, positive = (v: unknown): number | null => Number.isInteger(v) && (v as number) > 0 ? v as number : null;
const text = (v: unknown): string => typeof v === "string" ? v.trim().slice(0, 200) : "", ip = (v: unknown): string | null => typeof v === "string" && /^[0-9a-f:.]{3,45}$/i.test(v) ? v : null;

export type JoinInfo = { status: number | null; message: string; dataCenterId: number | null; address: string | null; udmuxAddress: string | null; queuePosition: number };
/** Any field may be missing, and the script inside may be an object or JSON text. */
export function parseJoinInfo(raw: unknown): JoinInfo {
  const o = obj(raw);
  let script: unknown = o["joinScript"];
  if (typeof script === "string") try { script = JSON.parse(script); } catch { script = null; }
  const j = obj(script), udmux = Array.isArray(j["UdmuxEndpoints"]) ? obj(j["UdmuxEndpoints"][0]) : {};
  return { status: Number.isInteger(o["status"]) ? o["status"] as number : null, message: text(o["message"]), dataCenterId: positive(j["DataCenterId"]), address: ip(j["MachineAddress"]), udmuxAddress: ip(udmux["Address"]), queuePosition: positive(o["queuePosition"]) ?? 0 };
}

/** What is remembered: never the ticket, never the server's address. */
export type RegionAnswer = { status: number | null; message: string; dc: number | null; queue: number; place: Place | null; hasScript: boolean };
export function answerFromJoin(i: JoinInfo): RegionAnswer {
  const hasScript = i.dataCenterId !== null || i.address !== null;
  return { status: i.status, message: i.message, dc: i.dataCenterId, queue: i.queuePosition, place: hasScript ? findPlace(i.dataCenterId, i.address, i.udmuxAddress) : null, hasScript };
}
/** An answer read back from the tab's storage, which page scripts can change. */
export function readAnswer(v: unknown): RegionAnswer | null {
  const o = obj(v), p = obj(o["place"]), city = text(p["city"]), country = text(p["country"]), cc = text(p["cc"]);
  if (typeof o["hasScript"] !== "boolean") return null;
  return { status: Number.isInteger(o["status"]) ? o["status"] as number : null, message: text(o["message"]), dc: positive(o["dc"]), queue: positive(o["queue"]) ?? 0, place: city && country && /^[A-Z]{2}$/.test(cc) ? { city, country, cc } : null, hasScript: o["hasScript"] };
}

export type RegionLine = { kind: "region" | "queue" | "private" | "message"; text: string; flag: string; queue: number; view: RegionView | null };
/** The card shows one line of about 30 letters: what matters comes first, the rest is in its tooltip. */
export function describeAnswer(a: RegionAnswer): RegionLine {
  const line = (kind: RegionLine["kind"], words: string): RegionLine => ({ kind, text: words, flag: "", queue: 0, view: null });
  if (a.hasScript) { const view = viewPlace(a.place, a.dc); return { kind: "region", text: view.label, flag: view.flag, queue: a.queue, view }; }
  if (a.queue > 0) return { ...line("queue", `In the join queue: place ${a.queue}`), queue: a.queue };
  if (a.status === STATUS_PRIVATE) return line("private", `No region: Roblox would not share it${a.message ? ` ("${a.message}")` : ""}.`);
  return line("message", a.message ? `Roblox says: ${a.message}` : a.status === null ? "No region: Roblox sent none." : `No region: Roblox answered with status ${a.status}.`);
}
export function joinErrorText(status: number, body: unknown): string {
  const errors = obj(body)["errors"], said = text(obj(Array.isArray(errors) ? errors[0] : null)["message"]) || text(obj(body)["message"]);
  return said ? `Roblox says: ${said}` : status === 401 || status === 403 ? "Roblox did not accept the lookup (are you logged in? it may also ask for a check)." : `Roblox answered with an error (${status}).`;
}

/** The servers one "Show regions" press asks about, in list order, those never asked before first. Not full ones: Roblox may put the account in their queue. */
export const pickRegionBatch = (list: readonly Pick<Srv, "id" | "playing" | "max">[], book: Pick<RegionBook, "has" | "asked">, cap = REGION_BATCH_CAP): string[] =>
  [...new Set(list.filter((r) => !isFull(r) && !book.has(r.id)).map((r) => r.id))].sort((a, b) => Number(book.asked(a)) - Number(book.asked(b))).slice(0, cap);

/** How many automatic lookups one page may still make. Presses do not count. */
export class AutoRegion {
  #sent = 0; #misses = 0;
  constructor(private readonly cap = REGION_AUTO_CAP, private readonly missLimit = REGION_AUTO_MISS_LIMIT) {}
  /** Roblox keeps refusing: asking more is pointless. */
  get stopped(): boolean { return this.#misses >= this.missLimit; }
  get left(): number { return this.stopped ? 0 : Math.max(0, this.cap - this.#sent); }
  take(): boolean { if (!this.left) return false; this.#sent++; return true; }
  record(a: Pick<RegionAnswer, "hasScript">): void { this.#misses = a.hasScript ? 0 : this.#misses + 1; }
}

export type RegionStore = { load(): Record<string, unknown>; save(all: Record<string, RegionAnswer>): void };
export type AskResult = { ok: true; answer: RegionAnswer; cached: boolean } | { ok: false; reason: "rate-limit" | "failed"; retryAfter: number; text: string };
/** A place, or a server that never tells it. All else (full, a queue, a passing "no") is true for a moment only. */
export const lasts = (a: RegionAnswer): boolean => a.hasScript || a.status === STATUS_PRIVATE;
export const REGION_MOMENT = 60_000;
/** One request per server and tab for what lasts, one a minute for the rest. A rate limit, a lost connection and a broken Roblox (5xx) are not kept. */
export class RegionBook {
  readonly #known = new Map<string, { a: RegionAnswer; till: number }>(); readonly #busy = new Map<string, Promise<AskResult>>();
  constructor(private readonly store: RegionStore | null = null) {
    try { for (const [k, v] of Object.entries(store?.load() ?? {}).slice(-REGION_STORE_CAP)) { const a = isServerId(k) ? readAnswer(v) : null; if (a && lasts(a)) this.#known.set(k, { a, till: Infinity }); } } catch { /* unreadable: start empty */ }
  }
  get size(): number { return this.#known.size; }
  get(id: string): RegionAnswer | undefined { const k = this.#known.get(id); return k && k.till > Date.now() ? k.a : undefined; }
  has(id: string): boolean { return !!this.get(id); }
  /** Also when the answer was only true for a moment. */
  asked(id: string): boolean { return this.#known.has(id); }
  ask(id: string, request: () => Promise<unknown>): Promise<AskResult> {
    const known = this.get(id), running = this.#busy.get(id);
    if (!isServerId(id)) return Promise.resolve({ ok: false, reason: "failed", retryAfter: 0, text: "Not a server ID." });
    if (known) return Promise.resolve({ ok: true, answer: known, cached: true });
    if (running) return running;
    const p = this.#send(id, request).finally(() => this.#busy.delete(id));
    this.#busy.set(id, p);
    return p;
  }
  async #send(id: string, request: () => Promise<unknown>): Promise<AskResult> {
    const no = (words: string): AskResult => ({ ok: false, reason: "failed", retryAfter: 0, text: words });
    let answer: RegionAnswer;
    try { answer = answerFromJoin(parseJoinInfo(await request())); }
    catch (e) {
      const { status: s, retryAfter, body } = obj(e), status = typeof s === "number" ? s : 0;
      if (status === 429) return { ok: false, reason: "rate-limit", retryAfter: Math.max(1, Number(retryAfter) || 30), text: "Roblox is limiting requests." };
      if (status < 400) return no("Couldn't reach Roblox.");
      if (status === 401 || status === 403 || status >= 500) return no(joinErrorText(status, body));
      answer = { status: null, message: joinErrorText(status, body).replace(/^Roblox says: /, ""), dc: null, queue: 0, place: null, hasScript: false };
    }
    this.#known.delete(id); this.#known.set(id, { a: answer, till: lasts(answer) ? Infinity : Date.now() + REGION_MOMENT });
    for (const k of this.#known.keys()) { if (this.#known.size <= REGION_STORE_CAP) break; this.#known.delete(k); }
    try { this.store?.save(Object.fromEntries([...this.#known].flatMap(([k, { a, till }]) => (till === Infinity ? [[k, a]] : [])))); } catch { /* full or blocked: remembered until the page closes */ }
    return { ok: true, answer, cached: false };
  }
}
