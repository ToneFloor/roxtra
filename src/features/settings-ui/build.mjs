// The settings page's own files: its words and Manage in f/, and the clips in clips/, whose address stays the same from version to version. The full page and the panel in Roblox's settings
// both load them when needed. Written by hand here because they are plain modules, not features.
import fs from "node:fs";
import path from "node:path";
import { evaluate, SRC, tablesPlugin } from "../../../build/plugins.mjs";
import { settingsTables } from "../../../build/tables.mjs";

const HERE = path.join(SRC, "features/settings-ui");
/** Nearly every setting is a switch that starts off: `unpack` in view/parts.ts puts these two back. */
export const slim = (list) => list.map(({ type, default: d, ...o }) => ({ ...o, ...(type === "toggle" ? {} : { type }), ...(d === false ? {} : { default: d }) }));

export async function build({ out, f, esbuild, base }) {
  const put = (file, data) => { fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true }); fs.writeFileSync(path.join(out, file), data); };
  const { build: make } = await evaluate(`export { build } from "./features/settings-ui/words";`);
  const films = path.join(HERE, "clips"), clips = fs.existsSync(films) ? fs.readdirSync(films).filter((n) => n.endsWith(".webm")).map((n) => n.slice(0, -5)) : [];
  for (const id of clips) put(`clips/${id}.webm`, fs.readFileSync(path.join(films, `${id}.webm`)));
  const { settings, more, popup } = make(clips);
  put(`${f}/settings.json`, JSON.stringify(slim(settings)));
  put(`${f}/settings-more.json`, JSON.stringify(more));
  put("options/popup.json", JSON.stringify(popup));
  const tables = await settingsTables(), rx = { "rx:settings": tables["rx:settings"], "rx:limits": tables["rx:limits"] };
  const r = await esbuild.build({ ...base, entryPoints: [path.join(HERE, "view/manage.ts")], format: "esm", outdir: "x", plugins: [tablesPlugin(rx)] });
  put(`${f}/settings-manage.js`, r.outputFiles[0].text);
  const kit = Object.keys(r.metafile.inputs).filter((n) => /src\/ui\/(?!dom|icons|corners)/.test(n) && Object.values(r.metafile.outputs)[0].inputs[n]?.bytesInOutput);
  if (kit.length) throw new Error(`settings-manage carries its own copy of ${kit.join(", ")}`);
}
