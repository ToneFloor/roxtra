let running = 0, ended = 0;
/** Counts one call as running until it answered. */
export async function tracked(job: () => Promise<void>): Promise<void> { running++; try { await job(); } finally { running--; ended = Date.now(); } }
/** The updater waits while this is true: a reload would cut off a call and leave a payment without an answer. The minute after a call
 *  counts too, because an upload is many calls in a row. */
export const mcpBusy = (): boolean => running > 0 || Date.now() - ended < 60_000;
