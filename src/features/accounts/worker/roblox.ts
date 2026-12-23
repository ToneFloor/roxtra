// The only requests of this area: who is signed in, and a picture.
import { AcctError, cleanAvatar, type Who } from "../vault/format";

const WHO = "https://users.roblox.com/v1/users/authenticated";
const heads = (ids: readonly number[]) => `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${ids.join(",")}&size=150x150&format=Png&isCircular=false`;

/** null: signed out, or (with "current") unknown. "protect" and "switch" throw when Roblox does not say for sure: an uncertain answer
 *  must stop us from replacing a login, never count as signed out. */
export async function whoAmI(mode: "current" | "protect" | "switch" = "current"): Promise<Who | null> {
  const unknown = () => {
    if (mode === "protect") throw new AcctError("unsaved", "ROXTRA couldn't tell which account is logged in, so nothing was changed.");
    if (mode === "switch") throw new AcctError("unverified", "Roblox couldn't verify this account. Try again later.");
    return null;
  };
  const res = await fetch(WHO, { credentials: "include", cache: "no-store", headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (res.status === 401) return null;
  if (res.status === 403) {
    const body = mode === "switch" ? await res.json().catch(() => null) as { errors?: unknown } | null : null;
    if (Array.isArray(body?.errors) && body.errors.some((e: { message?: unknown } | null) => e?.message === "User is moderated"))
      throw new AcctError("moderated", "Roblox restricted this account. Log in on Roblox to see the moderation notice.");
    return unknown();
  }
  if (res.status === 429) throw new AcctError("rate", "Roblox is limiting requests. Try again in a minute.");
  if (!res.ok) throw new AcctError("net", `Roblox answered ${res.status}. Try again in a moment.`);
  const j = await res.json() as { id?: unknown; name?: unknown; displayName?: unknown } | null;
  if (typeof j?.id !== "number" || !Number.isSafeInteger(j.id) || j.id <= 0 || typeof j.name !== "string") return unknown();
  return { userId: j.id, name: j.name, displayName: typeof j.displayName === "string" ? j.displayName : j.name };
}
/** By user id. Without those that have none in time: a picture never holds anything up for long. */
export async function headshots(ids: readonly number[], ms: number): Promise<Map<number, string>> {
  try {
    const res = await fetch(heads(ids), { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(ms) });
    const rows = res.ok ? (await res.json() as { data?: { targetId?: unknown; imageUrl?: unknown }[] }).data ?? [] : [];
    return new Map(rows.map((r) => [Number(r.targetId), cleanAvatar(r.imageUrl)] as const).filter(([, src]) => src));
  } catch { return new Map(); }
}
export const headshot = async (id: number): Promise<string> => (await headshots([id], 1000)).get(id) ?? "";
