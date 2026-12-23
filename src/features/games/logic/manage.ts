// For people who manage the experience: permission, links, free badges, and restarting or shutting down servers.
import type { Outcome } from "../../../core/net";
import { dataRows, positiveId, rec } from "./read";

/** `develop/v1/universes/multiget/permissions`. */
export const canManage = (resp: unknown, universeId: number): boolean => (dataRows(resp) ?? []).some((raw) => { const r = rec(raw); return r?.universeId === universeId && r.canManage === true; });

export const creatorHub = (universeId: number) => {
  const base = `https://create.roblox.com/dashboard/creations/experiences/${universeId}`;
  return { overview: `${base}/overview`, analytics: `${base}/analytics/overview` };
};

/** `badges/v1/universes/{id}/free-badges-quota`, a bare number. Roblox gives 5 a day, so more than a thousand means something else. */
export const parseQuota = (resp: unknown): number | null => (typeof resp === "number" && Number.isInteger(resp) && resp >= 0 && resp <= 1000 ? resp : null);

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
    label: "Restart old servers", title: "Restart old servers?", go: "Restart servers", danger: false,
    body: "Only servers that run an older version are affected. Their players are moved over, and up-to-date servers are left alone.",
    done: "Sent to Roblox. The older servers restart now.",
  },
  shutdown: {
    label: "Shut down all servers", title: "Shut down all servers?", go: "Shut down servers", danger: true,
    body: "This ends the game for everybody in it right now, whatever version they are on. New servers start when somebody joins.",
    done: "Sent to Roblox. The game's servers close now.",
  },
};
/** One request for both, as Creator Hub sends it. The flag alone decides whether servers on the latest version close too. */
export function serverActionRequest(action: ServerAction, universeId: number): { url: string; body: { universeId: number; closeOldVersionsOnly: boolean } } {
  if (!Number.isSafeInteger(universeId) || universeId <= 0) throw new Error("Not an experience id");
  return { url: "https://apis.roblox.com/matchmaking-api/v1/game-instances/launch-update", body: { universeId, closeOldVersionsOnly: action !== "shutdown" } };
}

export type ServerDeps = {
  /** From the address, never from the page: a page script could fake an element. */
  placeId(): number | null;
  viewer(): number | null;
  universeOf(placeId: number): Promise<number>;
  mayManage(universeId: number): Promise<boolean>;
  nameOf(universeId: number): Promise<string | null>;
  ask(action: ServerAction, name: string, universeId: number): Promise<boolean>;
  /** Must send once and never again. */
  send(url: string, body: unknown, as: number): Promise<Outcome<unknown>>;
};
export type ServerResult = { kind: "done" | "refused" | "unknown" | "cancelled"; text: string };

const no = (text: string): ServerResult => ({ kind: "refused", text });
const LEFT = "You left the page. Nothing was sent.", KEPT = "Your servers were not changed.";
const REFUSED = {
  account: "Another account is logged in now. Nothing was sent.",
  unchecked: "Couldn't check which account is logged in. Nothing was sent.",
  cancelled: LEFT,
  rate: `Roblox is rate limiting this. ${KEPT} Try again in a minute.`,
  challenge: `Roblox wants a security check first. ${KEPT} Use Creator Hub for this.`,
};
/** Checks, asks, checks again and sends once. This ends live servers with players in them. */
export async function runServerAction(action: ServerAction, d: ServerDeps): Promise<ServerResult> {
  const place = d.placeId(), as = d.viewer();
  if (place === null || as === null) return no("Couldn't tell which game this is. Nothing was sent.");
  let universe: number, may: boolean, name: string | null;
  try {
    universe = await d.universeOf(place);
    [may, name] = await Promise.all([d.mayManage(universe), d.nameOf(universe)]);
  } catch { return no("Roblox didn't answer. Nothing was sent."); }
  if (!may) return no("Your account can't manage this game. Nothing was sent.");
  if (!name) return no("Couldn't check the game's name. Nothing was sent.");
  const { url, body } = serverActionRequest(action, universe);
  if (!(await d.ask(action, name, universe))) return { kind: "cancelled", text: "" };
  if (d.viewer() !== as) return no("You switched accounts. Nothing was sent.");
  if (d.placeId() !== place) return no(LEFT);
  // from here on it may have happened: whatever is not a clear answer is "unknown", never "failed"
  const r = await d.send(url, body, as).catch(() => null);
  if (r?.state === "done") return { kind: "done", text: SERVER_ACTIONS[action].done };
  if (r?.state === "refused") return no(r.why === "answer" ? `Roblox refused (${r.status}). ${KEPT}` : REFUSED[r.why]);
  return { kind: "unknown", text: "Roblox didn't answer. Check your servers before trying again." };
}
