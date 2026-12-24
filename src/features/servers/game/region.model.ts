// Where a server stands: reads Roblox's join answer, puts it in words, remembers it, and limits how often ROXTRA asks. No page, no requests.
import { many } from "../../../core/format";
import { isFull, isServerId, type Srv } from "./model.shared";
import { findPlace, viewPlace, type Place, type RegionView } from "./regionTable";

/** Roblox's "private, reserved or refused". Ordinary public servers got it too, so it proves nothing. */
export const STATUS_PRIVATE = 12;
/** In sessionStorage: server id to RegionAnswer. */
export const REGION_KEY = "rx.servers.region";
// The settings' texts promise these four.
export const REGION_AUTO_CAP = 12, REGION_AUTO_MISS_LIMIT = 3, REGION_BATCH_PAUSE_MS = 1500, REGION_MOMENT = 60_000;
/** Servers per press of "Show regions": about 20 seconds with the pauses. */
export const REGION_BATCH_CAP = 10;
/** Answers kept, about 100 KB of the tab's 5 MB. */
export const REGION_STORE_CAP = 500;
/** Seconds to wait when Roblox limits us and does not say how long. */
const OWN_WAIT = 30;

export type JoinInfo = { status: number | null; message: string; dataCenterId: number | null; address: string | null; udmuxAddress: string | null; /** 0: none. */ queuePosition: number };
export type RegionAnswer = { status: number | null; message: string; dc: number | null; queue: number; place: Place | null; /** Roblox told something about where the server is. */ hasScript: boolean };
export type RegionLine = { kind: "region" | "queue" | "private" | "message"; text: string; flag: string; queue: number; view: RegionView | null };
export type RegionStore = { load(): Record<string, unknown>; save(all: Record<string, RegionAnswer>): void };
export type AskResult = { ok: true; answer: RegionAnswer; cached: boolean } | { ok: false; reason: "rate-limit" | "failed"; /** Seconds. */ retryAfter: number; text: string };
type Failure = Extract<AskResult, { ok: false }>;

// ── reading: anything may come in ──
/** Room for two sentences of Roblox's in a tooltip. */
const MESSAGE_MAX = 240;
const V4 = /^\d{1,3}(\.\d{1,3}){3}$/, V6 = /^(?=.*:.*:)[\da-f:.]{2,45}$/i;
const record = (v: unknown): Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v) ? v as Record<string, unknown> : {};
const words = (v: unknown): string => (typeof v === "string" ? v : "").trim().substring(0, MESSAGE_MAX);
const whole = (v: unknown): number | null => Number.isSafeInteger(v) ? v as number : null;
/** 0 for whatever is no whole number above 0. */
const count = (v: unknown): number => Math.max(0, whole(v) ?? 0);
const address = (v: unknown): string | null => typeof v === "string" && [V4, V6].some((form) => form.test(v)) ? v : null;
const first = (v: unknown): Record<string, unknown> => record(Array.isArray(v) ? v[0] : null);
const parsed = (v: unknown): unknown => { if (typeof v !== "string") return v; try { return JSON.parse(v); } catch { return null; } };

export const joinProbeBody = (placeId: number, serverId: string): { placeId: number; gameId: string } => ({ placeId, gameId: serverId });

/** Only these fields leave: the answer also holds a join ticket, which is as good as a login. */
export function parseJoinInfo(raw: unknown): JoinInfo {
  const r = record(raw), script = record(parsed(r["joinScript"]));
  return {
    status: whole(r["status"]), message: words(r["message"]), queuePosition: count(r["queuePosition"]),
    dataCenterId: count(script["DataCenterId"]) || null, address: address(script["MachineAddress"]), udmuxAddress: address(first(script["UdmuxEndpoints"])["Address"]),
  };
}
export function answerFromJoin({ status, message, dataCenterId: dc, queuePosition: queue, ...at }: JoinInfo): RegionAnswer {
  const addresses = [at.address, at.udmuxAddress];
  return { status, message, dc, queue, place: findPlace(dc, ...addresses), hasScript: [dc, ...addresses].some(Boolean) };
}

function storedPlace(v: unknown): Place | null {
  const raw = record(v), place: Place = { city: words(raw["city"]), country: words(raw["country"]), cc: words(raw["cc"]) };
  return Object.values(place).every(Boolean) && /^[A-Z]{2}$/.test(place.cc) ? place : null;
}
/** From storage, where any script of the page can write. */
export function readAnswer(v: unknown): RegionAnswer | null {
  const { status, message, dc, queue, place, hasScript } = record(v);
  if (typeof hasScript !== "boolean") return null;
  return { hasScript, place: storedPlace(place), status: whole(status), message: words(message), dc: count(dc) || null, queue: count(queue) };
}

// ── in words ──
const quote = (message: string): string => `Roblox: “${message}”`;

function whyNoRegion({ status, message, queue }: RegionAnswer): [Exclude<RegionLine["kind"], "region">, string] {
  if (queue) return ["queue", `Queue position ${queue}`];
  if (status === STATUS_PRIVATE) return ["private", message ? `Region not shared. ${quote(message)}` : "Region not shared by Roblox"];
  if (message) return ["message", quote(message)];
  return ["message", status === null ? "No region from Roblox" : `No region (status ${status})`];
}
export function describeAnswer(a: RegionAnswer): RegionLine {
  const view = a.hasScript ? viewPlace(a.place, a.dc) : null, [kind, text] = view ? ["region", view.label] as const : whyNoRegion(a);
  return { kind, text, view, flag: view?.flag ?? "", queue: a.queue };
}

const said = (body: unknown): string => words(first(record(body)["errors"])["message"]) || words(record(body)["message"]);
export function joinErrorText(status: number, body: unknown): string {
  const message = said(body);
  if (message) return quote(message);
  if (status === 401 || status === 403) return "Roblox did not accept the lookup. Check that you are logged in. Roblox may also want a security check.";
  return `The region lookup failed: Roblox gave error ${status}. Try again later.`;
}

// ── what is asked, and what is kept ──
/** Never asked before first, or the same few short-lived answers would be asked for at every press. */
export function pickRegionBatch(list: readonly Pick<Srv, "id" | "playing" | "max">[], book: { has(id: string): boolean; asked(id: string): boolean }, cap = REGION_BATCH_CAP): string[] {
  const ids = [...new Set(list.filter((s) => !isFull(s) && !book.has(s.id)).map((s) => s.id))];
  return [...ids.filter((id) => !book.asked(id)), ...ids.filter((id) => book.asked(id))].slice(0, cap);
}

/** A server never moves. A full one, a queue or an empty answer says nothing about where it is. */
export const lasts = ({ status, hasScript }: RegionAnswer): boolean => status === STATUS_PRIVATE || hasScript;

/** The count of automatic lookups. */
export class AutoRegion {
  /** Who brought no region since the last one that was found. */
  #row: string[] = [];
  #spare: number;
  readonly #enough: number;
  constructor(cap = REGION_AUTO_CAP, limit = REGION_AUTO_MISS_LIMIT) { this.#spare = cap; this.#enough = limit; }
  get stopped(): boolean { return this.#row.length >= this.#enough; }
  get left(): number { return this.stopped ? 0 : this.#spare; }
  take(): boolean {
    const may = this.left > 0;
    if (may) this.#spare -= 1;
    return may;
  }
  /** With `server`, its second no in one row adds nothing: one busy server must not stop the lookups for all others. Once stopped it stays so. */
  record({ hasScript }: { hasScript: boolean }, server = ""): void {
    if (this.stopped || (!hasScript && server && this.#row.includes(server))) return;
    this.#row = hasScript ? [] : [...this.#row, server];
  }
}

const failure = (text: string, retryAfter = 0): Failure => ({ ok: false, reason: retryAfter ? "rate-limit" : "failed", retryAfter, text });
/** What a failed request means: Roblox's own no about this server, which is an answer, or nothing about the server at all. */
function sortError(e: unknown): JoinInfo | Failure {
  const { status, retryAfter, body } = record(e), code = whole(status) ?? 0;
  if (!code) return failure("Roblox could not be reached. Try again in a moment.");
  if (code === 429) {
    const wait = Number.isFinite(retryAfter) && (retryAfter as number) >= 0 ? Math.ceil(retryAfter as number) || 1 : OWN_WAIT;
    return failure(`Roblox is limiting requests. Try again in ${many(wait, "second")}.`, wait);
  }
  const aboutServer = code >= 400 && code < 500 && code !== 401 && code !== 403;
  return aboutServer ? { ...parseJoinInfo(null), message: said(body) } : failure(joinErrorText(code, body));
}

/** The remembered answers. */
export class RegionBook {
  /** Oldest first. `came`: when, in ms. */
  readonly #held = new Map<string, { answer: RegionAnswer; came: number }>();
  readonly #out = new Map<string, Promise<AskResult>>();
  readonly #store: RegionStore | null;
  constructor(store: RegionStore | null = null) {
    this.#store = store;
    try {
      const saved = record(store?.load());
      for (const id of Object.keys(saved).filter(isServerId)) {
        const answer = readAnswer(saved[id]);
        if (answer && lasts(answer)) this.#put(id, answer);
      }
    } catch { /* blocked: start empty */ }
  }
  get size(): number { return this.#held.size; }
  asked(id: string): boolean { return this.#held.has(id); }
  has(id: string): boolean { return this.get(id) !== undefined; }
  get(id: string): RegionAnswer | undefined {
    const { answer, came = 0 } = this.#held.get(id) ?? {};
    return answer && (lasts(answer) || Date.now() - came < REGION_MOMENT) ? answer : undefined;
  }

  async ask(id: string, request: () => Promise<unknown>): Promise<AskResult> {
    if (!isServerId(id)) return failure("This server has no valid ID, so ROXTRA can't look it up.");
    const answer = this.get(id), onItsWay = this.#out.get(id);
    if (answer) return { ok: true, answer, cached: true };
    if (onItsWay) return onItsWay;
    const mine = this.#lookUp(id, request);
    this.#out.set(id, mine);
    try { return await mine; } finally { this.#out.delete(id); }
  }
  async #lookUp(id: string, request: () => Promise<unknown>): Promise<AskResult> {
    const got = await Promise.resolve().then(request).then(parseJoinInfo, sortError);
    if ("ok" in got) return got;
    const answer = answerFromJoin(got);
    this.#put(id, answer);
    if (lasts(answer)) this.#write();
    return { ok: true, answer, cached: false };
  }
  /** An answer asked anew goes to the end, as a new one. */
  #put(id: string, answer: RegionAnswer): void {
    const [oldest] = this.#held.keys();
    if (!this.#held.delete(id) && this.#held.size >= REGION_STORE_CAP) this.#held.delete(oldest!);
    this.#held.set(id, { answer, came: Date.now() });
  }
  #write(): void {
    const good = [...this.#held].flatMap(([id, { answer }]) => lasts(answer) ? [[id, answer] as const] : []);
    try { this.#store?.save(Object.fromEntries(good)); } catch { /* full or blocked: known until the page closes */ }
  }
}
