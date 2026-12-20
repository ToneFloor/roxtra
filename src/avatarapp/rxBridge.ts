// ROXTRA: the editor page <-> the roblox.com page that frames it (content/avatar-app.js). Messages go to https://www.roblox.com only.
//   {rxav:"ready"}  the avatar is loaded and drawn: the framing page keeps Roblox's editor hidden
//   {rxav:"fail"}   something needed failed (renderer, login, avatar read): the framing page shows Roblox's editor again
//   {rxav:"saved"}  a Save went through: the framing page asks Roblox for a fresh thumbnail
let sent = ""
export function tellParent(state: "ready" | "fail" | "saved", why = ""): void {
  if (state !== "saved" && sent) return // ready / fail: only the first one counts
  if (state !== "saved") sent = state
  try { if (window.parent !== window) window.parent.postMessage({ rxav: state, why: String(why).slice(0, 200) }, "https://www.roblox.com") } catch { /* not framed */ }
}
