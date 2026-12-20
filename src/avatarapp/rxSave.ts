// Adapted from roavatar-renderer (GPL-3.0) 1.11.1 dist/index.js (API.Avatar.UpdateAvatarModel, RBLXPost CSRF handshake)@1bced5f4556ac2c0e356d7c53605dbdf36a1c7ec, https://github.com/steinann/RoAvatar-Renderer. Modified for Roxtra.
// ROXTRA's Save: ONE write, PATCH avatar.roblox.com/v4/avatar (what Roblox's own editor uses, and it takes more than 3 hats), carrying
// only the parts that changed since the avatar was loaded or last saved (UpdateAssets with every asset's meta = position / rotation /
// scale / order, UpdateBodyColors, UpdateAvatarType, UpdateScales, UpdateBackground). RoAvatar's own Save sends up to five requests
// (set-scales, set-body-colors, set-player-avatar-type, set-wearing-assets, v4 background) and retries refused ones; this sends one,
// plus Roblox's CSRF handshake (a 403 that carries x-csrf-token, then the same request again with it). No blind retry of a refused write.
import { FLAGS, type Authentication, type OutfitModel } from "roavatar-renderer"
import { fetchFunc } from "./website/shared"

export const V4_AVATAR = "https://avatar.roblox.com/v4/avatar"
let saved: OutfitModel | undefined

/** The avatar as Roblox has it now (after the first read and after every Save). */
export function setSavedModel(m: OutfitModel): void { saved = m.clone() }
export const savedModel = () => saved

type Body = { updateTypes: string[], avatarDefinition: { updateAvatarConfig?: unknown, updateAvatarModel: Record<string, unknown> } }

/** What to send for `model`, compared with the saved one (everything when nothing is known). Empty updateTypes = nothing changed. */
export function saveBody(model: OutfitModel, base: OutfitModel | undefined = saved): Body {
  const now = model.outfit.toCleanJsonV4() as Record<string, unknown>
  const was = base ? base.outfit.toCleanJsonV4() as Record<string, unknown> : undefined
  const differs = (k: string) => !was || JSON.stringify(now[k]) !== JSON.stringify(was[k])
  const types: string[] = []
  const avatarModel: Record<string, unknown> = {}
  if (differs("assets")) { types.push("UpdateAssets"); avatarModel.assets = now.assets }
  if (differs("bodyColors")) { types.push("UpdateBodyColors"); avatarModel.bodyColors = now.bodyColors }
  if (differs("playerAvatarType")) { types.push("UpdateAvatarType"); avatarModel.playerAvatarType = now.playerAvatarType }
  if (differs("scale")) { types.push("UpdateScales"); avatarModel.scale = now.scale }
  const bg = model.background?.id || 0
  const body: Body = { updateTypes: types, avatarDefinition: { updateAvatarModel: avatarModel } }
  if (!base || bg !== (base.background?.id || 0)) { types.push("UpdateBackground"); body.avatarDefinition.updateAvatarConfig = { backgroundRequestModel: { id: bg } } }
  return body
}

/** Send the one PATCH. Resolves with the HTTP status (0 = network) and Roblox's answer text. */
export async function saveAvatarModel(auth: Authentication | undefined, model: OutfitModel, force = false): Promise<{ ok: boolean, status: number, text: string, sent: boolean }> {
  const body = saveBody(model, force ? undefined : saved)
  if (!body.updateTypes.length) return { ok: true, status: 200, text: "", sent: false }
  const json = JSON.stringify(body)
  const send = (token: string) => (FLAGS.FETCH_FUNC || fetchFunc)(V4_AVATAR, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": token }, body: json })
  try {
    let r = await send(auth?.getCachedToken() || "")
    if (r.status === 403) {
      const t = r.headers.get("x-csrf-token")
      if (t) { if (auth) auth.TOKEN = t; r = await send(t) }
    }
    const text = await r.text().catch(() => "")
    if (r.ok) setSavedModel(model)
    return { ok: r.ok, status: r.status, text, sent: true }
  } catch (e) {
    return { ok: false, status: 0, text: String(e), sent: true }
  }
}
