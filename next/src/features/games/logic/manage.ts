// For people who manage the experience: permission, links, free badges, and restarting or shutting down servers.
// Adapted from RoValra (GPL-3.0) src/content/features/games/freeBadgeQuota.js and serverControls.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Outcome } from "../../../core/net";
import { dataRows, positiveId, rec } from "./read";

/** `develop/v1/universes/multiget/permissions`: only an explicit yes for exactly this universe. */
export const canManage = (resp: unknown, universeId: number): boolean =>
  (dataRows(resp) ?? []).some((raw) => { const r = rec(raw); return r?.universeId === universeId && r.canManage === true; });

export const creatorHub = (universeId: number) => {
  const base = `https://create.roblox.com/dashboard/creations/experiences/${universeId}`;
  return { overview: `${base}/overview`, analytics: `${base}/analytics/overview` };
};

/** `badges/v1/universes/{id}/free-badges-quota` answers a bare number. */
export const parseQuota = (resp: unknown): number | null => (typeof resp === "number" && Number.isSafeInteger(resp) && resp >= 0 && resp <= 1000 ? resp : null);
export const quotaText = (n: number): string => `${n} left today`;

/** `apis/universes/v1/places/{placeId}/universe`. */
export function parseUniverse(resp: unknown): number {
  const id = positiveId(rec(resp)?.universeId);
  if (!id) throw new Error("Unreadable answer: no universe");
  return id;
}
/** `POST apis/core-content/v1/universe-eligibility/batch`: is this universe in all-ages review? Only a clear yes counts. */
export const underReview = (resp: unknown, universeId: number): boolean => rec(rec(rec(resp)?.universeEligibilities)?.[String(universeId)])?.underReview === true;

export type ServerAction = "restart" | "shutdown";
export const SERVER_ACTIONS: Record<ServerAction, { label: string; title: string; body: string; go: string; done: string; danger: boolean }> = {
  restart: {
    label: "Restart servers for updates", title: "Restart servers for updates?", go: "Restart servers", danger: false,
    body: "Servers running an old version of this experience close, and their players are moved to the latest version. Servers already on the latest version keep running.",
    done: "Servers on old versions are restarting.",
  },
  shutdown: {
    label: "Shut down all servers", title: "Shut down all servers?", go: "Shut down all servers", danger: true,
    body: "Every server of this experience closes, including servers on the latest version. Everyone playing is disconnected.",
    done: "All servers are shutting down.",
  },
};
/** The one request Creator Hub sends for both. */
export function serverActionRequest(action: ServerAction, universeId: number): { url: string; body: { universeId: number; closeOldVersionsOnly: boolean } } {
  if (!Number.isSafeInteger(universeId) || universeId <= 0) throw new Error("bad universe id");
  return { url: "https://apis.roblox.com/matchmaking-api/v1/game-instances/launch-update", body: { universeId, closeOldVersionsOnly: action === "restart" } };
}

export type ServerDeps = {
  /** From the address, never from the page. */
  placeId: () => number | null;
  viewer: () => number | null;
  universeOf: (placeId: number) => Promise<number>;
  mayManage: (universeId: number) => Promise<boolean>;
  nameOf: (universeId: number) => Promise<string | null>;
  ask: (action: ServerAction, name: string, universeId: number) => Promise<boolean>;
  /** Core's write(): sends once, as this account. */
  send: (url: string, body: unknown, as: number) => Promise<Outcome<unknown>>;
};
export type ServerResult = { kind: "done" | "refused" | "unknown" | "cancelled"; text: string };

/** Restart or shut down. Everything shown and sent comes from the address and Roblox's own answers; page elements are never asked. */
export async function runServerAction(action: ServerAction, d: ServerDeps): Promise<ServerResult> {
  const refused = (text: string): ServerResult => ({ kind: "refused", text }), nothing = "Nothing was sent.";
  const placeId = d.placeId(), as = d.viewer();
  if (as === null || placeId === null) return refused(`Couldn't tell which experience this is. ${nothing}`);
  let universeId: number, name: string | null;
  try {
    universeId = await d.universeOf(placeId);
    const [may, called] = await Promise.all([d.mayManage(universeId), d.nameOf(universeId)]);
    if (!may) return refused(`Your account can't manage this experience. ${nothing}`);
    name = called;
  } catch { return refused(`Roblox didn't answer. ${nothing}`); }
  if (!name) return refused(`Couldn't check the experience's name. ${nothing}`);
  if (!await d.ask(action, name, universeId)) return { kind: "cancelled", text: "" };
  if (d.viewer() !== as) return refused(`You switched accounts. ${nothing}`);
  if (d.placeId() !== placeId) return refused(`You left the page. ${nothing}`);
  const { url, body } = serverActionRequest(action, universeId);
  const r = await d.send(url, body, as).catch((): Outcome<unknown> => ({ state: "unknown", status: 0 }));
  if (r.state === "done") return { kind: "done", text: SERVER_ACTIONS[action].done };
  if (r.state === "unknown") return { kind: "unknown", text: "Roblox didn't answer. Check your servers before trying again." };
  return refused(r.why === "account" ? `Another account is signed in now. ${nothing}` : r.why === "unchecked" ? `Couldn't check which account is signed in. ${nothing}`
    : r.why === "cancelled" ? `You left the page. ${nothing}` : r.why === "rate" ? "Roblox is rate limiting this. Your servers were not changed. Try again in a minute."
    : r.why === "challenge" ? "Roblox wants a security check first. Your servers were not changed. Use Creator Hub for this." : `Roblox refused (${r.status}). Your servers were not changed.`);
}
