// The settings page's own files in f/: its words, the examples, their pictures and Manage. The full page and the panel in Roblox's settings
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
  const { build: make } = await evaluate(`export { build } from "./features/settings-ui/words";`), { settings, more, popup } = make();
  put(`${f}/settings.json`, JSON.stringify(slim(settings)));
  put(`${f}/settings-more.json`, JSON.stringify(more));
  put("options/popup.json", JSON.stringify(popup));
  const dir = path.join(HERE, "previews/pictures"), names = fs.readdirSync(dir).sort((a, b) => parseInt(a) - parseInt(b));
  put(`${f}/settings-pictures.json`, JSON.stringify(names.map((n) => `data:image/webp;base64,${fs.readFileSync(path.join(dir, n)).toString("base64")}`)));
  const tables = await settingsTables(), rx = { "rx:settings": tables["rx:settings"], "rx:limits": tables["rx:limits"] };
  for (const [name, file] of [["settings-previews", "previews/index.ts"], ["settings-manage", "view/manage.ts"]]) {
    const r = await esbuild.build({ ...base, entryPoints: [path.join(HERE, file)], format: "esm", outdir: "x", plugins: [tablesPlugin(rx)] });
    put(`${f}/${name}.js`, r.outputFiles[0].text);
    const kit = Object.keys(r.metafile.inputs).filter((f) => /src\/ui\/(?!dom|icons|corners)/.test(f) && Object.values(r.metafile.outputs)[0].inputs[f]?.bytesInOutput);
    if (kit.length) throw new Error(`${name} carries its own copy of ${kit.join(", ")}`);
  }
}
