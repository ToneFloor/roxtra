// content/core.js: the one script on every Roblox page. Reads the settings once, then runs the features this page needs.
import { EVERYWHERE, LISTED, PATTERN } from "rx:features";
import * as core from "./index";
import { createLoader } from "./loader";
import { readPage, type PageName } from "./pages";
import { createRuntime } from "./runtime";
import { settingsReady } from "./settings/store";
import type { Row } from "./types";

const loader = createLoader(core, (file) => import(chrome.runtime.getURL(`f/${file.replace("/", "-")}.js`)));
// Early scripts run right after this one in the same private world and use the same core. Page scripts can't see it.
Object.defineProperty(globalThis, "__rx", { value: loader.use });

const page = () => readPage(location, PATTERN);
/** The features of one page. A page file that will not load costs that page's features, never the ones for every page. */
const rowsFor = async (name: PageName): Promise<readonly Row[]> => LISTED.includes(name)
  ? loader.load(`page-${name}`, []).then((m) => m["ROWS"] as readonly Row[], (e) => { core.report("page", e); return []; }) : [];

const first = rowsFor(page().name); // side by side with the settings read
const runtime = createRuntime({ everywhere: EVERYWHERE, rowsFor, load: loader.load, page });
const started = settingsReady().then(async () => runtime.start(await first));
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  void started.then(() => runtime.deliver(String(msg?.type), msg?.data, sender)).then(respond, () => respond(null));
  return true;
});
