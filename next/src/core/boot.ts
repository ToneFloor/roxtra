// content/core.js: the one script on every Roblox page. Reads the settings once, then runs the features this page needs.
import { LISTED } from "rx:features";
import { first } from "./dom";
import * as core from "./index";
import { createLoader } from "./loader";
import { readPage, type PageName } from "./pages";
import { createRuntime } from "./runtime";
import { isChanged, settingsReady } from "./settings/store";
import type { Row } from "./types";

const loader = createLoader(core, (file) => import(chrome.runtime.getURL(`f/${file.replace("/", "-")}.js`)));
// Early scripts run right after this one in the same private world and use the same core. Page scripts can't see it.
Object.defineProperty(globalThis, "__rx", { value: loader.use });

const page = () => readPage(location);
type List = { ROWS: readonly Row[]; /** Codes of settings: with one of them changed, the page needs its second list, later-<name>. */ LATER?: string };
/** A list that will not load costs its features, never the other ones. The next change of a setting asks for it again. */
const list = (file: string): Promise<List> => loader.load(file, []).then((m) => m as List, (e) => { core.report("page", e); return { ROWS: [] }; });
/** The features of one page and of every page, with their packs. `later`: also those that are off until the user changes a setting, when that happened. */
const rowsFor = async (page: PageName, later = false): Promise<readonly Row[]> =>
  (await Promise.all((page === "create" ? [page] : ["all" as const, page]).filter((name) => LISTED.includes(name)).map(async (name) => {
    await loader.unpack(name);
    const { ROWS, LATER } = await list(`page-${name}`);
    if (!later || !LATER || !isChanged(LATER)) return ROWS;
    await loader.unpack(`later-${name}`);
    return [...ROWS, ...(await list(`later-${name}`)).ROWS];
  }))).flat();
/** Roblox's newer pages only say that somebody is signed in, not who. Ask once, before anything that needs to know starts. */
const who = async () => first('html:not(:has([name=user-data]))>.logged-in') && ((await loader.load("net", []))["whoIs"] as (life: object) => unknown)({ signal: {} });
const runtime = createRuntime({ rowsFor, load: loader.load, page, who });
// The packs of this page run right after this script, long before the settings are read.
const started = settingsReady().then(async () => runtime.start(await rowsFor(page().name)));
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  void started.then(() => runtime.deliver(String(msg?.type), msg?.data, sender)).then(respond, () => respond(null));
  return true;
});
