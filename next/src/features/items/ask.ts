// How this area asks Roblox: the core's read(), handed around as a function so that a test can answer instead.
import { read, viewer, type Life, type ReadOptions } from "../../core/net";

export type Ask = <T>(url: string, o: ReadOptions<T>) => Promise<T>;
/** Signed out there is no account to keep an answer for: then every part of the page shares it. */
export const asker = (life: Life): Ask => (url, o) => read(life, url, viewer() ? o : { ...o, private: false });
/** The status of a failed question; 0 when there was no answer at all. */
export const statusOf = (e: unknown): number => { const s = (e as { status?: unknown } | null)?.status; return typeof s === "number" ? s : 0; };
