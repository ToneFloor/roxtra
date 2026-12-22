// Export and import. The file holds logins in PLAIN TEXT, so the page makes the user type a word first. Its shape is frozen.
import { type Account, checkCookie, cleanColor, cleanLabel, cleanProfile, MAX_ACCOUNTS, type Profile } from "./format";

const FORMAT = "roxtra-accounts";
export const MAX_FILE = 2_000_000;
export const exportJson = (list: readonly { account: Account; cookie: string }[], now = Date.now()): string => JSON.stringify({
  format: FORMAT, version: 1, exportedAt: new Date(now).toISOString(),
  warning: "This file contains login sessions in plain text. Anyone with it can use these Roblox accounts. Keep it secret and delete it when done.",
  accounts: list.map(({ account: a, cookie }) => ({ userId: a.userId, name: a.name, displayName: a.displayName, label: a.label, color: a.color, avatar: a.avatar, cookie })),
}, null, 1);

export type Imported = { profile: Profile; cookie: string; label: string; color: string };
export function parseImport(text: unknown): { ok: true; items: Imported[]; skipped: number } | { ok: false; why: string } {
  if (typeof text !== "string" || text.length > MAX_FILE) return { ok: false, why: "That file is not an accounts export." };
  let d: { format?: unknown; accounts?: unknown } | null;
  try { d = JSON.parse(text) as typeof d; } catch { return { ok: false, why: "That file is not valid JSON." }; }
  if (!d || typeof d !== "object" || d.format !== FORMAT || !Array.isArray(d.accounts)) return { ok: false, why: "That file is not a ROXTRA accounts export." };
  const items: Imported[] = [], list = d.accounts.slice(0, 200) as unknown[];
  for (const x of list) {
    const a = (x && typeof x === "object" ? x : {}) as Record<string, unknown>, c = checkCookie(a.cookie), userId = a.userId;
    if (typeof userId !== "number" || !Number.isSafeInteger(userId) || userId <= 0 || !c.ok || items.length >= MAX_ACCOUNTS || items.some((i) => i.profile.userId === userId)) continue;
    items.push({ profile: cleanProfile({ ...a, userId }), cookie: c.value, label: cleanLabel(a.label), color: cleanColor(a.color, items.length) });
  }
  return items.length ? { ok: true, items, skipped: d.accounts.length - items.length } : { ok: false, why: "No usable accounts were found in that file." };
}
