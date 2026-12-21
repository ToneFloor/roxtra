import { setting } from "../../../core";
import { saveSettings } from "../save";
import { togglePreset } from "./parts";

/** Off, or back to the preset that was on before. "streamer.last" is not a setting: it only remembers. */
export async function toggleStreamer(): Promise<void> {
  const now = setting("streamer.preset");
  if (now !== "off") return saveSettings({ "streamer.preset": "off", "streamer.last": now });
  const g = await chrome.storage.local.get("roxtra.settings");
  await saveSettings({ "streamer.preset": togglePreset(now, (g["roxtra.settings"] as Record<string, unknown> | undefined)?.["streamer.last"]) });
}
