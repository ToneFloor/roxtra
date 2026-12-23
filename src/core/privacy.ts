// Streamer mode's one question: is this kind of private thing hidden right now? Used by page scripts, extension pages and the worker.
import type { Snapshot } from "./settings/store";
import { setting } from "./settings/store";

export type Part = "robux" | "ownName" | "friends" | "chat" | "groups" | "amounts" | "trades" | "servers" | "personal" | "roxtra";
const RECORDING: readonly Part[] = ["robux", "amounts", "ownName", "friends", "chat"];

export function hides(part: Part, get: Snapshot["get"] = setting): boolean {
  const mode = get("streamer.preset");
  if (mode === "off") return false;
  if (mode === "recording") return RECORDING.includes(part);
  if (mode === "custom") return get(`streamer.p.${part}`);
  return true; // "streaming", and anything unknown: hide
}
