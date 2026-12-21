// The coloured lines on an accessory that is being moved, turned or resized. They show which way each slider goes.
import { AttachmentWrapper, FindFirstMatchingAttachment, HumanoidDescriptionWrapper, type CFrame, type Instance, type Vector3 as RbxVector } from "roavatar-renderer";
import type { Object3D, Scene } from "three";
import type { Kind } from "../wire";
import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Quaternion, Vector3 } from "./three";

const AXES = [[0xd42327, new Vector3(-1, 0, 0)], [0x08a84b, new Vector3(0, 1, 0)], [0x0f5ff3, new Vector3(0, 0, -1)]] as const;
const UP = new Vector3(0, 1, 0), THIN = 0.018;

/** Solid where you can see it, faint where the body covers it. */
function both(geometry: CylinderGeometry, color: number, turn: Quaternion, at: Vector3): Mesh[] {
  return [new MeshBasicMaterial({ color, side: 2 }), new MeshBasicMaterial({ color, side: 2, opacity: 0.4, transparent: true, depthTest: false })].map((m) => {
    const x = new Mesh(geometry, m);
    x.quaternion.copy(turn); x.position.copy(at);
    return x;
  });
}
function make(kind: Kind): Object3D {
  const g = new Group();
  for (const [color, axis] of AXES) {
    const turn = new Quaternion().setFromUnitVectors(UP, axis), none = new Vector3();
    if (kind === "rotation") g.add(...both(new CylinderGeometry(1, 1, THIN * 2, 48, 1, true), color, turn, none));
    else if (kind === "position") g.add(...both(new CylinderGeometry(THIN, THIN, 2, 8), color, turn, none), ...both(new ConeGeometry(0.075, 0.22, 16), color, turn, axis.clone()));
    else g.add(...both(new CylinderGeometry(THIN, THIN, 1, 8), color, turn, axis.clone().multiplyScalar(0.5)), ...both(new CylinderGeometry(0.06, 0.06, 0.1, 12), color, turn, axis.clone()));
  }
  return g;
}

/** Where the item sits on the body, and how big it is. */
function find(rig: Instance, id: number): { at: CFrame; size: number } | null {
  const description = rig.FindFirstChildOfClass("Humanoid")?.FindFirstChildOfClass("HumanoidDescription");
  const item = description && (new HumanoidDescriptionWrapper(description).getAccessoryDescriptionWithId(BigInt(id))?.Prop("Instance") as Instance | undefined);
  const handle = item?.FindFirstChild("Handle");
  if (!handle?.className.includes("Part")) return null;
  const at = (handle.Prop("CFrame") as CFrame).clone(), size = handle.Prop("Size") as RbxVector;
  at.Orientation = [0, 0, 0];
  for (const a of handle.GetChildren()) {
    const on = a.className === "Attachment" ? FindFirstMatchingAttachment(a.Prop("Name") as string, rig) : undefined;
    if (on) { at.Orientation = new AttachmentWrapper(on).getWorldCFrame().Orientation; break; }
  }
  return { at, size: Math.max(1, (size.X + size.Y + size.Z) / 3) };
}

export function makeLines(scene: Scene) {
  const made = new Map<Kind, Object3D>();
  let shown: Object3D | null = null;
  return (rig: Instance | undefined, id: number, kind: Kind): void => {
    const where = rig && id ? find(rig, id) : null;
    if (!where) { if (shown) scene.remove(shown); shown = null; return; }
    let g = made.get(kind);
    if (!g) made.set(kind, g = make(kind));
    if (shown !== g) { if (shown) scene.remove(shown); scene.add(shown = g); }
    where.at.getTHREEMatrix().decompose(g.position, g.quaternion, g.scale);
    g.scale.setScalar(where.size);
  };
}
