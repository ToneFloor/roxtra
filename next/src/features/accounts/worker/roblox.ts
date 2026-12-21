// The only requests of this area: who is signed in, and a picture.
import { AcctError, cleanAvatar, type Who } from "../vault/format";

const WHO = "https://users.roblox.com/v1/users/authenticated";
const head = (id: number) => `https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=150x150&format=Png&isCircular=false`;

/** null: signed out, or (with "current") unknown. "protect" and "switch" throw when Roblox does not say for sure: an uncertain answer
 *  must stop us from replacing a login, never count as signed out. */
export async function whoAmI(mode: "current" | "protect" | "switch" = "current"): Promise<Who | null> {
  const unknown = () => {
    if (mode === "protect") throw new AcctError("unsaved", "ROXTRA could not tell which account is signed in, so nothing was changed.");
    if (mode === "switch") throw new AcctError("unverified", "Roblox couldn't verify this account. Try again later.");
    return null;
  };
  const res = await fetch(WHO, { credentials: "include", cache: "no-store", headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
  if (res.status === 401) return null;
  if (res.status === 403) {
    const body = mode === "switch" ? await res.json().catch(() => null) as { errors?: unknown } | null : null;
    if (Array.isArray(body?.errors) && body.errors.some((e: { message?: unknown } | null) => e?.message === "User is moderated"))
      throw new AcctError("moderated", "Roblox restricted this account. Sign in on Roblox to see the moderation notice.");
    return unknown();
  }
  if (res.status === 429) throw new AcctError("rate", "Roblox says too many requests. Wait a minute and try again.");
  if (!res.ok) throw new AcctError("net", `Roblox answered ${res.status}. Try again in a moment.`);
  const j = await res.json() as { id?: unknown; name?: unknown; displayName?: unknown } | null;
  if (typeof j?.id !== "number" || !Number.isSafeInteger(j.id) || j.id <= 0 || typeof j.name !== "string") return unknown();
  return { userId: j.id, name: j.name, displayName: typeof j.displayName === "string" ? j.displayName : j.name };
}
/** "" when there is none in time. A picture never holds anything up for long. */
export async function headshot(id: number, ms = 1000): Promise<string> {
  try {
    const res = await fetch(head(id), { credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(ms) });
    return res.ok ? cleanAvatar((await res.json() as { data?: { imageUrl?: unknown }[] }).data?.[0]?.imageUrl) : "";
  } catch { return ""; }
}
/** Another account may be signed in from here on: drop what the worker remembers about the last one. Never fails.
 *  Need (core): its viewer code owns these three keys and its alarms; this becomes a call to it. */
export const forgetViewer = async (): Promise<void> => {
  await Promise.allSettled([chrome.storage.session.remove("rx.pt.uid"), chrome.storage.local.remove(["rx.us.last", "rx.us.mark"])]);
};
