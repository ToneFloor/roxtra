// The remembered result of the bot check, in Roblox's page storage: read as untrusted, and cleaned up.
import type { BotScore } from "../../profile/public.shared";
import { count, num, rec } from "./read";

const PREFIX = "rx.bot.", LEVELS = ["none", "some", "lots", "unknown"] as const;
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
/** Good for 30 minutes; "no verdict" (signed out: no player tokens) for 5, so signing in is noticed soon. */
function parse(text: string | null, now: number): BotScore | null {
  let v: unknown;
  try { v = JSON.parse(text ?? "null"); } catch { return null; }
  const t = num(rec(v)?.t), s = rec(rec(v)?.s), level = LEVELS.find((l) => l === s?.level), sampled = count(s?.sampled), bots = count(s?.bots), pct = count(s?.pct);
  if (t === null || !level || sampled === null || bots === null || pct === null || pct > 100) return null;
  const age = now - t;
  return age >= 0 && age < (level === "unknown" ? 5 : 30) * 60_000 ? { sampled, bots, pct, level } : null;
}
export const readBots = (store: Store, placeId: number, now: number): BotScore | null => parse(store.getItem(PREFIX + placeId), now);
export function saveBots(store: Store, placeId: number, s: BotScore, now: number): void {
  const keys = Array.from({ length: store.length }, (_, i) => store.key(i)).filter((k): k is string => !!k?.startsWith(PREFIX));
  for (const k of keys) if (!parse(store.getItem(k), now)) store.removeItem(k);
  store.setItem(PREFIX + placeId, JSON.stringify({ t: now, s }));
}
