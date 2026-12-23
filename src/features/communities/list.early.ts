// Keeps the place of the bar above the Communities list free before Roblox draws it, so the list does not move down when the bar comes.
// Only when the bar stood there on the last visit: nobody without one sees a gap. list.feature.ts takes it over.
import type { Early } from "../../core/types";
import { freeRoom, holdRoom, keepRoom } from "./list-box";

export const early: Early = { pages: ["communities"] };
export function run(): void {
  holdRoom();
  const SETTINGS = "roxtra.settings"; // core/settings/store.ts KEY; importing it would cost more than the rest
  void chrome.storage.local.get(SETTINGS).then((g) => { if ((g[SETTINGS] as Record<string, unknown> | undefined)?.["groups.listTools"] === false) { freeRoom(); keepRoom(0); } }); // on by default
}
