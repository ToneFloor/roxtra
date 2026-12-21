// The record of uploads and payments, `mcp.jobs`. Same key and shape as 0.8.0, and shared with the payment gate for page purchases, so every
// change happens under one browser-wide lock: read, change, write as one step. Never put a code, a cookie or a key in a job.
import { isObj, type Obj } from "./value";

export type Job = { id: string; kind: string; at: number; state: string; creator?: string; fileHash?: string; quote?: unknown; token?: string; ids?: Obj };
export type NewJob = Partial<Job> & { kind: string; state: string };
type Jobs = Record<string, Job>;
const KEY = "mcp.jobs", DAYS_7 = 7 * 86_400_000, MAX = 200;

/** Sent or about to be, with no known result. */
export const isOpen = (j: Job): boolean => j.state === "sending" || j.state === "unknown";
async function read(): Promise<Jobs> {
  const v = (await chrome.storage.local.get(KEY))[KEY];
  if (v !== undefined && !isObj(v)) throw new Error("The saved payment record cannot be read, so nothing is paid or uploaded."); // never start over with an empty one
  return (v ?? {}) as Jobs;
}
/** One change at a time, in every ROXTRA page and the worker. */
export const locked = <T>(run: () => Promise<T>): Promise<T> => navigator.locks.request(KEY, run) as Promise<T>;

function put(all: Jobs, j: NewJob): Job {
  const id = j.id ?? crypto.randomUUID(), old = all[id];
  return all[id] = { ...old, ...j, id, at: old?.at ?? Date.now() };
}
/** An open payment is never dropped: forgetting it would allow a second charge. The rest: 7 days, 200 in all. */
async function write(all: Jobs): Promise<void> {
  const list = Object.values(all), open = list.filter(isOpen), now = Date.now();
  const done = list.filter((j) => !isOpen(j) && now - j.at < DAYS_7).sort((a, b) => b.at - a.at).slice(0, Math.max(0, MAX - open.length));
  await chrome.storage.local.set({ [KEY]: Object.fromEntries([...open, ...done].map((j) => [j.id, j])) });
}
const newest = (all: Jobs, match: (j: Job) => boolean): Job | null => Object.values(all).filter(match).sort((a, b) => b.at - a.at)[0] ?? null;

export const getJob = async (id: string): Promise<Job | null> => (await read())[id] ?? null;
export const findJob = async (match: (j: Job) => boolean): Promise<Job | null> => newest(await read(), match);
/** Create a job, or merge fields into the one with this id. */
export const saveJob = (j: NewJob): Promise<Job> => locked(async () => { const all = await read(), job = put(all, j); await write(all); return job; });
/** Look for an open job and save a new one as one step: two callers can never both see "nothing open". `make` gets the open one; null saves nothing. */
export const reserve = (match: (j: Job) => boolean, make: (open: Job | null) => NewJob | null): Promise<{ open: Job | null; job: Job | null }> => locked(async () => {
  const all = await read(), open = newest(all, (j) => isOpen(j) && match(j)), next = make(open);
  const before = open && { ...open }, job = next && put(all, next);
  if (job) await write(all);
  return { open: before, job };
});
