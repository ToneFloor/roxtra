// Per-sender token buckets for the worker messages that open tabs or reach the network (security report 2026-12-19, low):
// a compromised content script must not be able to loop rx-open-tabs / rx-open-page / rx-open-playtime / rx-rolimons-player.
// Pure and in-memory only: no listeners, no storage, so it never wakes the worker. A worker restart refills every bucket,
// which is fine (a restart itself is rate-limited by the browser).
type Bucket = { tokens: number; at: number };
/** burst = messages allowed at once; everyMs = one more message allowed per this many ms. */
export const MSG_LIMITS: Record<string, { burst: number; everyMs: number }> = {
  "rx-open-tabs": { burst: 3, everyMs: 5_000 },
  "rx-open-page": { burst: 5, everyMs: 2_000 },
  "rx-open-playtime": { burst: 3, everyMs: 5_000 },
  "rx-rolimons-player": { burst: 20, everyMs: 1_500 },
};
const MAX_BUCKETS = 500;
const buckets = new Map<string, Bucket>();

/** Who sent it: the tab and frame for a content script, else the page URL / origin (extension pages). */
export function senderKey(s: chrome.runtime.MessageSender | undefined): string {
  if (s?.tab?.id !== undefined) return `t${s.tab.id}:${s.frameId ?? 0}`;
  return `u${s?.origin ?? s?.url ?? "?"}`;
}

/** true = let this message through (and spend a token). Types without a limit always pass. */
export function allowMessage(type: string, sender: chrome.runtime.MessageSender | undefined, now = Date.now()): boolean {
  const lim = MSG_LIMITS[type];
  if (!lim) return true;
  const key = type + "|" + senderKey(sender);
  let b = buckets.get(key);
  if (!b) {
    if (buckets.size >= MAX_BUCKETS) buckets.delete(buckets.keys().next().value!); // oldest first
    b = { tokens: lim.burst, at: now };
  } else buckets.delete(key); // re-insert below: Map order = least recently used first
  b.tokens = Math.min(lim.burst, b.tokens + Math.max(0, now - b.at) / lim.everyMs);
  b.at = now;
  buckets.set(key, b);
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}

/** Tests only. */
export const resetMessageLimits = () => buckets.clear();
