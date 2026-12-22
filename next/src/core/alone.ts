/** `run` when no tab is running something under this name; null: one is, and nothing was run. It never waits. "account@<id>": changing that account.
 *  The lock is roblox.com's, so a page script can hold it (then nothing runs) or take it away (then `run` goes on). */
export async function alone<T>(name: string, run: () => Promise<T>): Promise<T | null> {
  let r: Promise<T> | null = null;
  await navigator.locks.request(`roxtra-${name}`, { ifAvailable: true }, (lock) => lock ? r = run() : null).catch(() => {});
  return r;
}
