// Saving settings from a Roblox page. The worker checks every id and value and writes; the page never writes settings itself.
// The one place that knows how, until the core has its own `save` ("Needs" in docs/rewrite/areas/look.md).
import type { Patch } from "../../core";

export async function saveSettings(patch: Patch & { "streamer.last"?: string }): Promise<void> {
  if (await chrome.runtime.sendMessage({ type: "rx-save-settings", patch }) !== true) throw new Error("Could not save the setting. Reload the page and try again.");
}
