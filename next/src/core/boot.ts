// content/core.js: the one script on every Roblox page. Reads the settings once, then runs the features this page needs.
import { LISTED } from "rx:features";
import * as core from "./index";
import { createLoader } from "./loader";
import { readPage, type PageName } from "./pages";
import { createRuntime } from "./runtime";
import { settingsReady } from "./settings/store";
import type { Row } from "./types";

const loader = createLoader(core, (file) => import(chrome.runtime.getURL(`f/${file.replace("/", "-")}.js`)));
// Early scripts run right after this one in the same private world and use the same core. Page scripts can't see it.
Object.defineProperty(globalThis, "__rx", { value: loader.use });

const page = () => readPage(location);
/** The features of one page, or of "all", and their pack. A list that will not load costs those features, never the other ones. */
const rowsFor = async (name: PageName | "all"): Promise<readonly Row[]> => {
  if (!LISTED.includes(name)) return [];
  await loader.unpack(name);
  return loader.load(`page-${name}`, []).then((m) => m["ROWS"] as readonly Row[], (e) => { core.report("page", e); return []; });
};
const runtime = createRuntime({ rowsFor, load: loader.load, page });
// The packs of this page run right after this script, long before the settings are read.
const started = settingsReady().then(async () => {
  const { name } = page();
  runtime.start((await Promise.all([...(name === "create" ? [] : [rowsFor("all")]), rowsFor(name)])).flat());
});
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  void started.then(() => runtime.deliver(String(msg?.type), msg?.data, sender)).then(respond, () => respond(null));
  return true;
});
