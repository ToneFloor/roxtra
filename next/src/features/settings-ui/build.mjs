// Writes the settings page's words as data (words.ts). f/ because the panel on Roblox's settings page reads them too.
import fs from "node:fs";
import path from "node:path";
import { evaluate } from "../../../build/plugins.mjs";

export async function build({ out }) {
  const { build: make } = await evaluate(`export { build } from "./features/settings-ui/words";`);
  const { settings, more, popup } = make();
  for (const [file, data] of [["f/settings.json", settings], ["f/settings-more.json", more], ["options/popup.json", popup]]) {
    fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
    fs.writeFileSync(path.join(out, file), JSON.stringify(data));
  }
}
