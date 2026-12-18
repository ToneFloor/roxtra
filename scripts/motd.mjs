// Build step for the retro Home greeting: messages/motd.txt (owner-editable, one message per line) -> the built-in list.
// build.mjs serves it as the virtual module "rx:motd" (src/content/motdData.ts re-exports it into content/motd-data.js).
// The parsing rules live in src/shared/motd.ts (the page uses the same code for the user's own list); here a bad line FAILS the build.
// node scripts/motd.mjs  -> checks the file and prints the message count.
import * as esbuild from "esbuild";
import fs from "node:fs";

export const MOTD_FILE = "messages/motd.txt";

let rules;
async function loadRules() {
  if (!rules) {
    const js = (await esbuild.build({ entryPoints: ["src/shared/motd.ts"], bundle: true, format: "esm", write: false })).outputFiles[0].text;
    rules = await import("data:text/javascript;base64," + Buffer.from(js).toString("base64"));
  }
  return rules;
}

/** Parse `text` strictly: throws an Error listing every bad line (file:line, reason, the text) when any line is invalid or none is left. */
export async function buildMotd(text, file = MOTD_FILE) {
  const { parseMotd } = await loadRules();
  const { messages, errors, dupes } = parseMotd(text);
  if (errors.length) {
    throw new Error(`${file}: ${errors.length} bad line(s), fix them and rebuild:\n` +
      errors.map((e) => `  ${file}:${e.line}: ${e.reason}\n    ${e.text}`).join("\n"));
  }
  if (!messages.length) throw new Error(`${file}: no messages found (one message per line, # for comments)`);
  return { messages, dupes };
}

/** esbuild plugin: `import { MOTD } from "rx:motd"` -> the checked list. Re-read on every build (watch mode picks up edits). */
export const motdPlugin = {
  name: "rx-motd",
  setup(build) {
    build.onResolve({ filter: /^rx:motd$/ }, () => ({ path: "motd", namespace: "rx-motd" }));
    build.onLoad({ filter: /.*/, namespace: "rx-motd" }, async () => {
      const { messages, dupes } = await buildMotd(fs.readFileSync(MOTD_FILE, "utf8"));
      return {
        contents: `export const MOTD = ${JSON.stringify(messages)};`, loader: "js", watchFiles: [fs.realpathSync(MOTD_FILE)],
        warnings: dupes ? [{ text: `${MOTD_FILE}: ${dupes} duplicate line(s) dropped` }] : [],
      };
    });
  },
};

if (import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/").split("/").pop())) {
  try { const { messages, dupes } = await buildMotd(fs.readFileSync(MOTD_FILE, "utf8")); console.log(`${MOTD_FILE}: ${messages.length} messages ok${dupes ? `, ${dupes} duplicate(s) dropped` : ""}`); }
  catch (e) { console.error(e.message); process.exit(1); }
}
