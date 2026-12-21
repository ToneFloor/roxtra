// The record of payments, kept by the worker. "Payment started" is saved before anything is sent, so a payment without a clear end blocks a
// repeat: from another tab, after a reload, and between pages and MCP. Same key and shape as 0.8.0's MCP jobs, which also holds its uploads.
import { locked } from "../../../core/lock";
import { row } from "./offer";
import type { End, Job, Ledger, Payment, Reserved, Spend } from "./types";

const KEY = "mcp.jobs", RUN = "rx.buyRun", FLYING = "rx.buySent", TTL = 7 * 86_400_000, MAX = 200, RUN_MS = 90_000;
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

/** Open payments outlive the 7 days and the cap: forgetting one would allow a second charge. */
async function write(jobs: Jobs): Promise<void> {
  const now = Date.now(), all = Object.values(jobs), open = all.filter(isOpen);
  const rest = all.filter((j) => !isOpen(j) && now - j.at < TTL).sort((a, b) => b.at - a.at).slice(0, Math.max(0, MAX - open.length));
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

/** The same thing: same action and target, or the same item reached by another address (a raw request knows only Roblox's sale ids). */
function same(j: Job, s: Pick<Spend, "uid" | "kind" | "target" | "ids">): boolean {
  if (j.creator !== `user:${s.uid}` || j.kind !== s.kind) return false;
  return j.ids?.["target"] === s.target || ["item", "product"].some((k) => j.ids?.[k] != null && j.ids[k] === s.ids?.[k]);
}
/** Sent and not answered yet. */
async function flying(id: string, at: number | null): Promise<void> {
  const all = await session(FLYING), now = Date.now();
  await chrome.storage.session.set({ [FLYING]: Object.fromEntries([...Object.entries(all).filter(([k, v]) => k !== id && typeof v === "number" && now - v < 60_000), ...(at === null ? [] : [[id, at] as const])]) });
}

export const ledger: Ledger = {
  reserve: (s, o = {}) => locked(async (): Promise<Reserved> => {
    const jobs = await readJobs(), open = newest(jobs, (j) => isOpen(j) && same(j, s));
    if (open) {
      const busy = Date.now() - (Number((await session(FLYING))[open.id]) || 0) < 60_000; // another tab is waiting for its answer right now
      if (busy || !(o.again === true || o.again === open.id)) return { ok: false, open };
    } else if (typeof o.again === "string") return { ok: false, open: jobs[o.again] ?? { id: o.again, kind: s.kind, at: Date.now(), state: "done" } }; // it was settled meanwhile: look again first
    if (!open && Object.values(jobs).filter(isOpen).length >= MAX) throw new Error("Too many unclear payments");
    const token = open?.token ?? crypto.randomUUID();
    const job = put(jobs, { id: open?.id ?? o.id ?? crypto.randomUUID(), kind: s.kind, creator: `user:${s.uid}`, state: "sending", token, ...(s.quote === undefined ? {} : { quote: s.quote }), ids: { ...open?.ids, ...s.ids, target: open?.ids?.["target"] ?? s.target } });
    await write(jobs);
    await flying(job.id, Date.now());
    return { ok: true, job: { ...job, token }, again: !!open };
  }),
  settle: (uid, id, end: End) => locked(async () => {
    await flying(id, null).catch(() => {});
    const jobs = await readJobs(), j = jobs[id];
    if (!j || j.creator !== `user:${uid}` || !isOpen(j)) return;
    put(jobs, { ...j, state: end });
    await write(jobs);
  }),
  open: (s) => locked(async () => newest(await readJobs(), (j) => isOpen(j) && same(j, s))),
  lease: (uid, id, on) => locked(async () => {
    const all = await session(RUN) as Record<string, Lease>, now = Date.now(), had = all[uid];
    if (had && had.id !== id && had.until > now) return false;
    if (on) all[uid] = { id, until: now + RUN_MS }; else delete all[uid];
    await chrome.storage.session.set({ [RUN]: all });
    return true;
  }),
};

export const paymentOf = (j: Job): Payment => ({ id: j.id, kind: j.kind, target: String(j.ids?.["target"] ?? ""), name: typeof j.ids?.["name"] === "string" ? j.ids["name"] : null, price: typeof j.quote === "number" ? j.quote : null, at: j.at });
