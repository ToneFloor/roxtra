// Pure helpers for the game-page tools ported from RoValra (content/gameTools.ts). No DOM, no network: test/unit/gametools.test.mjs.
// Adapted from RoValra (GPL-3.0) src/content/features/games/freeBadgeQuota.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/games/serverControls.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/games/thumbnails/altText.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** badges.roblox.com/v1/universes/{id}/free-badges-quota answers a bare number: badges the experience can still create for free today. */
export function parseQuota(resp: unknown): number | null {
  return typeof resp === "number" && Number.isSafeInteger(resp) && resp >= 0 && resp <= 1000 ? resp : null;
}
export const quotaText = (n: number) => `${n} left today`;

/** develop.roblox.com/v1/universes/multiget/permissions -> may the viewer manage this universe? Anything unclear = no. */
export function canManage(resp: unknown, universeId: number): boolean {
  const list = isObj(resp) && Array.isArray(resp.data) ? resp.data : [];
  const row = list.find((r) => isObj(r) && Number(r.universeId ?? r.id) === universeId) ?? (list.length === 1 ? list[0] : undefined);
  return isObj(row) && row.canManage === true;
}

export type ServerAction = "restart" | "shutdown";
export const SERVER_ACTIONS: Record<ServerAction, { label: string; title: string; body: string; done: string; danger: boolean }> = {
  restart: {
    label: "Restart servers for updates", title: "Restart servers for updates?",
    body: "Servers running an old version of this experience close, and their players are moved to the latest version. Servers already on the latest version keep running.",
    done: "Servers on old versions are restarting.", danger: false,
  },
  shutdown: {
    label: "Shut down all servers", title: "Shut down all servers?",
    body: "Every server of this experience closes, including servers on the latest version. Everyone playing is disconnected.",
    done: "All servers are shutting down.", danger: true,
  },
};

/** The one request Creator Hub's own "Restart servers" / "Shut down all servers" send (apis.roblox.com matchmaking-api). */
export function serverActionRequest(action: ServerAction, universeId: number): { url: string; body: { universeId: number; closeOldVersionsOnly: boolean } } {
  if (!Number.isSafeInteger(universeId) || universeId <= 0) throw new Error("bad universe id");
  return {
    url: "https://apis.roblox.com/matchmaking-api/v1/game-instances/launch-update",
    body: { universeId, closeOldVersionsOnly: action === "restart" },
  };
}

/** A thumbnail's alt text worth showing: trimmed, not empty, not just the experience's own name (Roblox's default). */
export function usefulAlt(alt: string | null | undefined, gameName: string | null | undefined): string {
  const a = (alt ?? "").replace(/\s+/g, " ").trim();
  if (!a) return "";
  const g = (gameName ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  return g && a.toLowerCase() === g ? "" : a.slice(0, 1000);
}
