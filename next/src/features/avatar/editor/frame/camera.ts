// Where the camera is. "free" and "photo" belong to the user's hand; the profile cameras are the ones Roblox takes its pictures with.
// Adapted from RoAvatar (GPL-3.0) src/react/avatarPreview.tsx and generic/cameraData.ts, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { CFrame, deg, getCameraCFrameForAvatarCustomized, getCameraCFrameForHeadshotCustomized, getCameraCFrameForHeadshotNonCustomized, getThumbnailCameraCFrame, lerp, lerpCFrame, RBXRenderer, type Instance } from "roavatar-renderer";
import type { Camera } from "../wire";

const FREE_FOV = 70, MOVE = 0.25; // seconds
const byHand = (c: Camera) => c.view === "free" || c.view === "photo";

export function makeCamera(still: () => boolean) {
  let now: Camera = { view: "free", fov: FREE_FOV, yaw: 0, distance: 1 }, from: { at: number; place: CFrame; fov: number } | null = null, fov = FREE_FOV;
  function here(): CFrame {
    const c = RBXRenderer.firstScene.camera, turn = c.rotation.clone().reorder("YXZ"), f = new CFrame();
    f.Position = [c.position.x, c.position.y, c.position.z];
    f.Orientation = [deg(turn.x), deg(turn.y), deg(turn.z)];
    return f;
  }
  function wanted(rig: Instance, c: Camera): { place: CFrame | undefined; fov: number } {
    if (c.view === "head") return { place: getCameraCFrameForHeadshotCustomized(rig, c.fov, c.yaw, c.distance), fov: c.fov };
    if (c.view === "body") return { place: getCameraCFrameForAvatarCustomized(rig, c.fov, c.yaw), fov: c.fov };
    if (c.view === "headOld") { const r = getCameraCFrameForHeadshotNonCustomized(rig); return { place: r.cframe, fov: r.fov }; }
    return { place: getThumbnailCameraCFrame(rig, FREE_FOV), fov: FREE_FOV };
  }
  return {
    get byHand() { return byHand(now); },
    get now() { return now; },
    set(c: Camera): void {
      if (c.view !== now.view && !still()) from = { at: performance.now(), place: here(), fov };
      now = c;
    },
    /** true while it glides. */
    tick(rig: Instance): boolean {
      const controls = RBXRenderer.firstScene.controls, part = from ? Math.min(1, (performance.now() - from.at) / 1000 / MOVE) : 1;
      if (controls) { controls.enabled = byHand(now) && part === 1; controls.maxDistance = part === 1 ? 25 : 8; }
      let place: CFrame | undefined;
      if (byHand(now)) { controls?.update(); fov = now.view === "photo" ? now.fov : FREE_FOV; place = part < 1 ? here() : undefined; }
      else { const w = wanted(rig, now); place = w.place; fov = w.fov; }
      if (place && from && part < 1) RBXRenderer.setCameraCFrame(lerpCFrame(from.place, place, part));
      else if (place) RBXRenderer.setCameraCFrame(place);
      RBXRenderer.setCameraFov(from && part < 1 ? lerp(from.fov, fov, part) : fov);
      if (part === 1) from = null;
      return part < 1;
    },
  };
}
