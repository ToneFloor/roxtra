// Adapted from RoAvatar (GPL-3.0) src/main.tsx@18a7c4fd2a3d488bf4a74b5d459524be23a7d416, https://github.com/steinann/RoAvatar. Modified for Roxtra.
// ROXTRA Avatar Editor: entry of the extension page avatar/page/index.html, framed on roblox.com/my/avatar by content/avatar-app.js
// (src/content/avatarApp.ts) while the setting avatar.studio is on. Only the editor part of RoAvatar's main.tsx is kept: no website
// features, no review reminder, no test/debug globals that write. Roblox API calls go through ROXTRA's worker (background/avatarFetch.ts),
// like RoAvatar's own background fetch; CDN files are fetched directly (Roblox's CDN answers with Access-Control-Allow-Origin: *).
// The page tells its parent when it is up ({rxav:"ready"}) or failed ({rxav:"fail"}), so the parent can fall back to Roblox's editor.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { FLAGS, RBXRenderer } from 'roavatar-renderer'
import { getSetting, OnSettingChange } from './react/generic/settings.ts'
import { fetchFunc } from './website/shared.ts'
import { tellParent } from './rxBridge.ts'

//firefox compatibility
const nativeArrayBuffer = Response.prototype.arrayBuffer
Response.prototype.arrayBuffer = async function arrayBuffer() {
  return structuredClone(await nativeArrayBuffer.call(this))
}

// ROXTRA: "Mute hat and item sounds" (s-mute-sounds). The renderer plays accessory Sounds through its own AudioContexts:
// keep them in a list so muting also silences a sound that is already playing (looping hat sounds), not only new ones.
const audioContexts: AudioContext[] = []
const NativeAudioContext = window.AudioContext
window.AudioContext = class extends NativeAudioContext {
  constructor(o?: AudioContextOptions) { super(o); audioContexts.push(this); if (!FLAGS.AUDIO_ENABLED) void this.suspend() }
} as typeof AudioContext
function setMuted(muted: boolean) {
  FLAGS.AUDIO_ENABLED = !muted
  for (const c of audioContexts) void (muted ? c.suspend() : c.resume()).catch(() => {})
}

async function initEditor() {
  const urlParams = new URLSearchParams(window.location.search)
  const theme = urlParams.get("theme") === "light" ? "light" : "dark"
  document.documentElement.dataset.theme = theme
  document.getElementById(theme === "dark" ? "style-light-theme" : "style-dark-theme")?.remove()

  FLAGS.UPDATE_SKELETON = true
  FLAGS.ANIMATE_SKELETON = true
  FLAGS.SHOW_SKELETON_HELPER = false
  FLAGS.USE_LOCAL_SKELETONDESC = false
  FLAGS.ENABLE_API_MESH_CACHE = true
  FLAGS.ENABLE_API_RBX_CACHE = false
  FLAGS.HIDE_LAYERED_CLOTHING = false
  FLAGS.ENABLE_HSR = true
  FLAGS.CACHE_HSR_HITS = true
  FLAGS.ONLINE_ASSETS = false
  FLAGS.ASSETS_PATH = chrome.runtime.getURL("avatar/assets/rbxasset/")
  FLAGS.RIG_PATH = chrome.runtime.getURL("avatar/assets/")
  FLAGS.USE_WORKERS = true
  // the renderer's default worker is a blob: URL, which an extension page's CSP refuses: use the bundled worker file (RoAvatar's renderer-worker.ts)
  FLAGS.GET_WORKER_FUNC = () => new Worker(chrome.runtime.getURL("avatar/page/worker.js"))
  FLAGS.VERBOSE_LOGGING = false
  FLAGS.USE_ASSEMBLY = true
  FLAGS.LAYERED_CLOTHING_COOLDOWN = 0.25
  FLAGS.FETCH_FUNC = fetchFunc
  // ROXTRA: the renderer would resend a refused write once (API_REQUEST_RETRY): a failed save, outfit edit or emote change could reach
  // Roblox twice. fetchFunc retries failed reads (GET) once instead; writes are sent once (plus Roblox's CSRF handshake).
  FLAGS.API_REQUEST_RETRY = false

  const postprocessingEnabled = await getSetting("s-postprocessing", false) as boolean
  FLAGS.USE_POST_PROCESSING = postprocessingEnabled
  FLAGS.POST_PROCESSING_IS_DOUBLE_SIZE = postprocessingEnabled

  setMuted(await getSetting("s-mute-sounds", false) as boolean)
  getSetting("s-rbfquality", false).then((result) => {
    FLAGS.RBF_PATCH_ENABLED = !result
  })

  OnSettingChange.Connect((name, value) => {
    if (name === "s-mute-sounds") setMuted(!!value)
    if (name === "s-rbfquality") {
      FLAGS.RBF_PATCH_ENABLED = !value
      for (const renderDesc of RBXRenderer.firstScene.renderDescs.values()) {
        if ("meshDesc" in renderDesc && typeof renderDesc.meshDesc === "object" && renderDesc.meshDesc !== null && "layerDesc" in renderDesc.meshDesc) {
          renderDesc.meshDesc.layerDesc = undefined
        }
      }
    }
  })

  const ok = await RBXRenderer.fullSetup(true, true, true)
  if (ok === false) { tellParent("fail", "renderer"); return }
  RBXRenderer.wellLitDirectionalLightIntensity *= 2.25
  if (!postprocessingEnabled) {
    if (RBXRenderer.directionalLight2) RBXRenderer.directionalLight2.visible = false
    RBXRenderer.firstScene.msaa = 0
  }
  RBXRenderer.setBackgroundColor(theme === "light" ? "#f2f2f3" : "#2b2d33")
  RBXRenderer.getRendererElement().style.zIndex = "-1"

  createRoot(document.getElementById('root') || document.body).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

initEditor().catch((e) => { console.error(e); tellParent("fail", String(e?.message ?? e)) })
