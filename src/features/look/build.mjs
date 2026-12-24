// Build step of the look area: messages/motd.txt becomes f/look-messages.js. A bad line stops the build with its line number.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate } from "../../../build/plugins.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const FILE = path.resolve(HERE, "../../../messages/motd.txt");

export async function checkMessages(text, file = "messages/motd.txt") {
  const { parseMotd } = await evaluate(`export { parseMotd } from "./features/look/home/motd";`);
  const { messages, errors, dupes } = parseMotd(text);
  if (errors.length) throw new Error(`${file}: ${errors.length} bad line(s), fix them and rebuild:\n${errors.map((e) => `  ${file}:${e.line}: ${e.reason}\n    ${e.text}`).join("\n")}`);
  if (!messages.length) throw new Error(`${file}: no messages found (one message per line, # for comments)`);
  return { messages, dupes };
}

export async function build({ out, f, esbuild, base }) {
  const { messages } = await checkMessages(fs.readFileSync(FILE, "utf8"));
  const lines = { name: "lines", setup(b) {
    b.onResolve({ filter: /^rx:look-messages$/ }, (a) => ({ path: a.path, namespace: "lines" }));
    b.onLoad({ filter: /.*/, namespace: "lines" }, () => ({ contents: `export const LINES = ${JSON.stringify(messages)};` }));
  } };
  const r = await esbuild.build({ ...base, entryPoints: [path.join(HERE, "home/messages.ts")], format: "esm", outdir: "x", plugins: [lines] });
  fs.writeFileSync(path.join(out, f, "look-messages.js"), r.outputFiles[0].text);
}
