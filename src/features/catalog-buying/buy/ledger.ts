// The record of payments, kept by the worker. "Payment started" is saved before anything is sent, so a payment without a clear end blocks a
// repeat: from another tab, after a reload, and between pages and MCP. Same key and shape as 0.8.0's MCP jobs, which also holds its uploads.
import { locked } from "../../../core/lock";
import { row } from "./offer";
import type { End, Job, Ledger, Payment, Reserved, Spend } from "./types";

const KEY = "mcp.jobs", RUN = "rx.buyRun", FLYING = "rx.buySent", TTL = 7 * 86_400_000, MAX = 200, RUN_MS = 90_000;
/** Longer than one try can take: gate.ts starts no request after 60 s, and one request ends after 30. */
const FLY_MS = 120_000;
/** How long Roblox can still say "not owned" about an item that was paid for. Our guess: no official figure found.
 *  shortcut: a clock that is changed by hand makes this wait shorter or longer; it needs a second clock if that ever matters. */
const LATE_MS = 10 * 60_000;
type Jobs = Record<string, Job>;
type Lease = { id: string; until: number };

// Every read, change and write is one step under the browser's lock, for all tabs and MCP. Nothing is kept in a variable: each worker part has
// its own copy of this file, and the worker sleeps.
const session = async (key: string): Promise<Record<string, unknown>> => row((await chrome.storage.session.get(key))[key]) ?? {};
async function readJobs(): Promise<Jobs> {
  const v: unknown = (await chrome.storage.local.get(KEY))[KEY];
  if (v === undefined) return {};
  if (!row(v)) throw new Error("The payment record can't be read"); // keep it, and buy nothing
  return v as Jobs;
}
export const isOpen = (j: Job): boolean => j.state === "sending" || j.state === "unknown";
const newest = (jobs: Jobs, match: (j: Job) => boolean): Job | null => Object.values(jobs).filter((j) => row(j) && match(j)).sort((a, b) => b.at - a.at)[0] ?? null;

const day = (t: number): string => new Date(t).toISOString().slice(0, 10);
/** What a guest paid today. Everything counts that Roblox did not clearly refuse, also a payment with no answer. */
const spentBy = (jobs: Jobs, name: string): number => Object.values(jobs).reduce((n, j) => n + (row(j) && j.guest?.name === name && j.state !== "failed" && day(j.at) === day(Date.now()) ? j.guest.robux : 0), 0);
export const guestSpent = (name: string): Promise<number> => locked(async () => spentBy(await readJobs(), name));

/** Bought so short ago that "not owned" or "expired" may be an old answer. `reserve` refuses only "buy" for it: the others can be paid for again on purpose. */
const justPaid = (j: Job, from: number): boolean => ["buy", "buy_resale", "ps_renew"].includes(j.kind) && j.state === "done" && Number(j.ids?.["ended"]) > from - LATE_MS;
/** Open payments outlive the 7 days and the cap: forgetting one would allow a second charge. So do purchases that just ended, and a guest's payments of today: they count for the limit. */
async function write(jobs: Jobs): Promise<void> {
  const now = Date.now(), all = Object.values(jobs), keep = (j: Job): boolean => isOpen(j) || justPaid(j, now) || ((j.guest?.robux ?? 0) > 0 && day(j.at) === day(now)), open = all.filter(keep);
  const rest = all.filter((j) => !keep(j) && now - j.at < TTL).sort((a, b) => b.at - a.at).slice(0, Math.max(0, MAX - open.length));
  await chrome.storage.local.set({ [KEY]: Object.fromEntries([...open, ...rest].map((j) => [j.id, j])) });
}
const put = (jobs: Jobs, j: Partial<Job> & { kind: string; state: string }): Job => {
  const id = j.id ?? crypto.randomUUID(), old = jobs[id];
  return jobs[id] = { ...old, ...j, id, at: old?.at ?? Date.now() };
};

// ── plain jobs, for MCP's uploads and publishes ──
export const getJob = (id: string): Promise<Job | null> => locked(async () => (await readJobs())[id] ?? null);
export const findJob = (match: (j: Job) => boolean): Promise<Job | null> => locked(async () => newest(await readJobs(), match));
/** Creates or updates a job (merging fields). Never put a 2-step code, cookie or secret in one. */
export const saveJob = (j: Partial<Job> & { kind: string; state: string }): Promise<Job> => locked(async () => {
  const jobs = await readJobs(), job = put(jobs, j);
  await write(jobs);
  return job;
});

/** Whose Robux: a payout's target is the group that pays, whoever of its managers asks. */
const payerOf = (s: Pick<Spend, "kind" | "target" | "payer">): string | undefined => s.payer ?? (s.kind === "payout" ? `group:${s.target}` : undefined);
const jobPayer = (j: Job): string | undefined => (j.ids?.["payer"] ?? (j.kind === "payout" ? `group:${String(j.ids?.["target"])}` : undefined)) as string | undefined;
/** Item ids in one spelling, also those that an older version saved. Names keep their capitals. */
const plain = (v: unknown): string => String(v).replace(/[\da-f-]{36}/gi, (x) => x.toLowerCase());
/** The same thing: same payer (or the same person asks), same action and target, or the same item reached by another address (a raw request knows
 *  only Roblox's sale ids). */
function same(j: Job, s: Pick<Spend, "uid" | "kind" | "target" | "ids" | "payer">): boolean {
  const payer = payerOf(s);
  if (j.kind !== s.kind || !(j.creator === `user:${s.uid}` || (payer && jobPayer(j) === payer))) return false;
  return plain(j.ids?.["target"]) === plain(s.target) || ["item", "product"].some((k) => j.ids?.[k] != null && plain(j.ids[k]) === plain(s.ids?.[k]));
}
/** Roblox can't tell that a repeat of this try is the same payment: no key, or a raw request with a key of its own. */
const bare = ({ kind, ids }: Pick<Spend, "kind" | "ids">): boolean => /^buy/.test(kind) && (!!ids?.["raw"] || (kind === "buy" && !ids?.["item"]));
/** Tries that were sent and not answered yet, as "payment|try". Two of one payment can be on their way when the first one is very slow. */
const inAir = async (): Promise<[string, number][]> => Object.entries(await session(FLYING)).filter((e): e is [string, number] => typeof e[1] === "number" && Date.now() - e[1] < FLY_MS);
async function flying(id: string, attempt: string, on: boolean): Promise<void> {
  const k = `${id}|${attempt}`, rest = (await inAir()).filter(([x]) => x !== k);
  await chrome.storage.session.set({ [FLYING]: Object.fromEntries(on ? [...rest, [k, Date.now()]] : rest) });
}

export const ledger: Ledger = {
  reserve: (s, o = {}) => locked(async (): Promise<Reserved> => {
    const jobs = await readJobs(), open = newest(jobs, (j) => isOpen(j) && same(j, s));
    if (open) {
      const busy = (await inAir()).some(([k]) => k.startsWith(`${open.id}|`)); // another tab is waiting for its answer right now
      if (busy || !(o.again === true || o.again === open.id)) return { ok: false, open };
      // the user says it did not go through. Free only when every try carries the key: else Roblox takes the money twice if an earlier one still arrives
      const sent = open.ids?.["sent"] ?? open.at, last = bare(s) ? sent : open.ids?.["bare"] ?? (bare(open) ? sent : 0);
      if (o.again !== true && Date.now() - Number(last) < LATE_MS) return { ok: false, open };
    } else if (typeof o.again === "string") return { ok: false, open: jobs[o.again] ?? { id: o.again, kind: s.kind, at: Date.now(), state: "done" } }; // it was settled meanwhile: look again first
    // the confirm was read before this was paid for: another tab, or MCP, was faster
    const paid = open ? null : newest(jobs, (j) => j.state === "done" && (Number(j.ids?.["ended"]) >= s.since || (s.kind === "buy" && o.again !== true && justPaid(j, s.since))) && same(j, s));
    if (paid) return { ok: false, open: paid };
    if (!open && Object.values(jobs).filter(isOpen).length >= MAX) throw new Error("Too many unclear payments");
    if (o.guest) {
      const left = o.guest.perDay - spentBy(jobs, o.guest.name);
      if (o.guest.robux > Math.max(0, left)) { const error = `This costs ${o.guest.robux} Robux, and the owner's limit leaves ${Math.max(0, left)} for today. Nothing was spent.`; throw Object.assign(new Error(error), { ok: false, code: "limit_reached", error }); }
    }
    const token = open?.token ?? crypto.randomUUID(), payer = payerOf(s), now = Date.now();
    const job = put(jobs, { id: open?.id ?? o.id ?? crypto.randomUUID(), kind: s.kind, creator: open?.creator ?? `user:${s.uid}`, state: "sending", token, ...(s.quote === undefined ? {} : { quote: s.quote }), ...(o.guest ? { guest: { name: o.guest.name, robux: o.guest.robux } } : {}), ids: { ...open?.ids, ...s.ids, ...(payer ? { payer } : {}), target: open?.ids?.["target"] ?? s.target, sent: now, ...(bare(s) ? { bare: now } : {}), ...(open ? { again: 1 } : {}) } });
    await write(jobs);
    await flying(job.id, o.id ?? "", true);
    return { ok: true, job: { ...job, token }, again: !!open };
  }),
  settle: (uid, id, end: End, by) => locked(async () => {
    if (by !== "proof") await flying(id, by ?? "", false).catch(() => {});
    const jobs = await readJobs(), j = jobs[id];
    if (!j || !(j.creator === `user:${uid}` || jobPayer(j)) || !isOpen(j)) return;
    // a refused try says nothing about the other tries of the same payment, and a read nothing about a request that is still on its way
    const others = end === "failed" && ((by !== "proof" && !!j.ids?.["again"]) || await inAir().then((l) => l.some(([k]) => k.startsWith(`${id}|`)), () => true));
    const to = others ? "unknown" : end;
    put(jobs, { ...j, state: to, ...(to === "done" ? { ids: { ...j.ids, ended: Date.now() } } : {}) });
    await write(jobs);
  }),
  open: (s) => locked(async () => newest(await readJobs(), (j) => isOpen(j) && same(j, s))),
  paid: (s) => locked(async () => !!newest(await readJobs(), (j) => justPaid(j, Date.now()) && same(j, s))),
  lease: (uid, id, on) => locked(async () => {
    const all = await session(RUN) as Record<string, Lease>, now = Date.now(), had = all[uid];
    if (had && had.id !== id && had.until > now) return false;
    if (on) all[uid] = { id, until: now + RUN_MS }; else delete all[uid];
    await chrome.storage.session.set({ [RUN]: all });
    return true;
  }),
};

export const paymentOf = (j: Job): Payment => ({ id: j.id, kind: j.kind, target: String(j.ids?.["target"] ?? ""), name: typeof j.ids?.["name"] === "string" ? j.ids["name"] : null, price: typeof j.quote === "number" ? j.quote : null, at: j.at, ...(typeof j.ids?.["transfer"] === "string" ? { transfer: j.ids["transfer"] } : {}) });
