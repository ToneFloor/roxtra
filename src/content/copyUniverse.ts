import { rbx } from "../shared/api";

export async function universeOf(placeId: number): Promise<string | null> {
  if (!Number.isSafeInteger(placeId) || placeId <= 0) return null;
  const r = await rbx<{ universeId?: number }>(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`, { ttl: 600_000, retry429: false });
  return typeof r?.universeId === "number" && Number.isSafeInteger(r.universeId) && r.universeId > 0 ? String(r.universeId) : null;
}
