import { readStored, setting } from "../../../core";
import { saveSettings } from "../../../core/settings/save";
import { togglePreset } from "./parts";

/** Off, or back to the preset that was on before. "streamer.last" is not a setting: it only remembers. */
export async function toggleStreamer(): Promise<void> {
  const now = setting("streamer.preset");
  if (now !== "off") return saveSettings({ "streamer.preset": "off", "streamer.last": now });
  await saveSettings({ "streamer.preset": togglePreset(now, (await readStored())["streamer.last"]) as "streaming" });
}
