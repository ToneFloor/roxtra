// Turns the head and the chest towards a point. Adapted from RoAvatar (GPL-3.0) src/react/generic/lookAnimation.ts, https://github.com/steinann/RoAvatar. Modified for Roxtra.
import { CFrame, dot, lerpCFrame, lerpVec3, normalize, specialClamp, Vector3, type BasePartWrapper, type Instance, type Vec3 } from "roavatar-renderer";

/** `weight` 0 to 1. Nothing happens when the point is behind the avatar, or on R6. */
export function lookAt(rig: Instance, target: Vec3, weight: number): void {
  const head = rig.Child("Head"), chest = rig.Child("UpperTorso");
  if (!head || !chest || weight <= 0) return;
  const headNode = (head.w as BasePartWrapper).GetAssemblyNode(), neck = headNode.getParentConnector(), waist = (chest.w as BasePartWrapper).GetAssemblyNode().getParentConnector();
  if (!neck?.HasProperty("Transform") || !waist?.HasProperty("Transform")) return;
  const rest = headNode.traversedRestCFrame.lookVector(), to = normalize(CFrame.lookAt((head.Prop("CFrame") as CFrame).Position, target).rotationOnly().lookVector());
  const inFront = specialClamp(dot(rest, to), 0, 0.3) / 0.3;
  const turn = CFrame.lookAt([0, 0, 0], normalize(lerpVec3(new Vector3(...rest), new Vector3(...to), inFront).toVec3())).inverse();
  neck.setProperty("Transform", lerpCFrame(neck.Prop("Transform") as CFrame, turn, weight * 0.6));
  waist.setProperty("Transform", lerpCFrame(waist.Prop("Transform") as CFrame, turn, weight * 0.4));
}
