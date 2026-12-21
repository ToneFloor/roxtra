// What the editor and its 3D frame say to each other over one private port. The frame draws and nothing else: it holds no login, sends no change
// and can only ask our worker where an item's file is.
import { message } from "../../../core/messages";
import type { Colors, Scales, WAsset } from "../look/types";

export type Drawing = { type: "R6" | "R15"; assets: WAsset[]; colors: Colors; scales: Scales; /** 0: none. */ background: number };
/** free: the user turns it. head and body: Roblox's profile picture cameras; the old ones are what Roblox uses without own settings. */
export type View = "free" | "photo" | "head" | "body" | "headOld" | "bodyOld";
export type Camera = { view: View; fov: number; yaw: number; distance: number };
export type Kind = "position" | "rotation" | "scale";
export type Light = { color: string; power: number };
export type Scene = { sun: Light; moon: Light; background: string; clear: boolean; shadow: boolean; ambient: boolean; /** Look at the camera, 0 to 1. */ face: number };
export type Options = { effects: boolean; /** Better fitting layered clothing, slower. */ quality: boolean; mute: boolean; still: boolean; light: boolean };
export type PictureType = "png" | "jpeg" | "webp";
export type ToFrame =
  | { t: "start"; options: Options }
  | { t: "options"; options: Options }
  | { t: "look"; look: Drawing }
  /** "idle", "run", "emote.<id>" or "id.<animation id>". */
  | { t: "anim"; name: string }
  /** Stop at `at` (0 to 1 of the clip), or go on with null. */
  | { t: "hold"; at: number | null }
  | { t: "camera"; camera: Camera }
  | { t: "lines"; id: number; kind: Kind }
  | { t: "scene"; scene: Scene | null }
  | { t: "sunHere"; which: "sun" | "moon" }
  | { t: "center" } | { t: "jump" } | { t: "face" }
  | { t: "shot"; n: number; size: number; type: PictureType }
  | { t: "picture"; n: number; look: Drawing; size: number };
export type FromFrame =
  /** The first picture is there. */
  | { t: "drawn" }
  | { t: "fail"; why: string }
  /** null: the last look is drawn without trouble. */
  | { t: "trouble"; text: string | null }
  /** The user moved away from the avatar: offer to go back. */
  | { t: "off"; on: boolean }
  /** Dragged or scrolled while a profile camera is on. */
  | { t: "turn"; yaw: number; distance: number }
  | { t: "file"; n: number; file: Blob | null };

/** Where one item's file is. The answer is an address on Roblox's file server, or how Roblox refused. */
export const itemFile = /* @__PURE__ */ message<{ id: number; format: string }, { url: string } | { status: number }>("rx-avatar-file", { from: "frame", limit: [400, 20],
  input: (v) => {
    const o = v as { id?: unknown; format?: unknown } | null;
    if (!o || typeof o.id !== "number" || !Number.isSafeInteger(o.id) || o.id <= 0) return null;
    return o.format === "" || o.format === "avatar_meshpart_accessory" || o.format === "avatar_meshpart_head" ? { id: o.id, format: o.format } : null;
  } });
/** Files come from Roblox's file server only. */
export const isFileUrl = (v: unknown): v is string => { try { const u = new URL(v as string); return typeof v === "string" && u.protocol === "https:" && !u.port && !u.username && u.hostname.endsWith(".rbxcdn.com"); } catch { return false; } };
export const modeKind = { move: "position", rotate: "rotation", scale: "scale" } as const;
