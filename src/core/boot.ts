// content/core.js: the one script on every Roblox page. Reads the settings once, then runs the features this page needs.
import { BARE } from "rx:features";
import { again, doc, wait } from "./again";
import { writing, wrote } from "./dom";
import * as core from "./index";
import { createLoader } from "./loader";
import { readPage, type PageName } from "./pages";
import { createRuntime } from "./runtime";
import { isChanged, settingsReady } from "./settings/store";
import type { Row } from "./types";

// `nth`: a browser may remember an address that failed
const loader = createLoader(core, (file, nth) => import(chrome.runtime.getURL(`${__RX_F__}/${file.replace("/", "-")}.js${nth ? "?" + nth : ""}`)));
// Early scripts run right after this one in the same private world and use the same core. Page scripts can't see it.
Object.defineProperty(globalThis, "__rx", { value: loader.use });

const page = () => readPage(location);
type List = { ROWS: readonly Row[]; /** Codes of settings: with one of them changed, the page needs its second list, later-<name>. */ LATER?: string };
const lost = new Set<string>();
/** A list that will not load costs its features, never the other ones, and is asked for again. */
const list = (file: string): Promise<List> => (loader.load(file, []) as Promise<unknown> as Promise<List>).catch((e) => {
  core.report("page", e);
  if (!lost.has(file)) { lost.add(file); void wait(3000).then(() => again(new AbortController(), "page", () => loader.load(file, []).then(() => { lost.delete(file); return runtime.more(); }))); }
  return { ROWS: [] };
});
/** The features of one page and of every page, with their packs. `later`: also those that are off until the user changes a setting, when that happened. */
const rowsFor = async (page: PageName, later = false): Promise<readonly Row[]> =>
  (await Promise.all((page === "create" ? [page] : ["all" as const, page]).filter((name) => !BARE.includes(name)).map(async (name) => {
    await loader.unpack(name);
    const { ROWS, LATER } = await list(`page-${name}`);
    if (!later || !LATER || !isChanged(LATER)) return ROWS;
    await loader.unpack(`later-${name}`);
    return [...ROWS, ...(await list(`later-${name}`)).ROWS];
  }))).flat();
const runtime = createRuntime({ rowsFor, bring: loader.bring, page });
// The packs of this page run right after this script, long before the settings are read.
// Settings that can't be read are asked for again until they can: without them nothing of ours would be on the page until a reload.
const begin = (ms = 3000): Promise<void> => settingsReady().then(async () => runtime.start(await rowsFor(page().name)), async (e) => {
  core.report("settings", e);
  await wait(ms);
  if (chrome.runtime?.id) await begin(30_000);
});
const started = begin();
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  void started.then(() => runtime.deliver(String(msg?.type), msg?.data, sender)).then(respond, () => respond(null));
  return true;
});

// ROXTRA was updated or restarted under this page: this copy can load and ask nothing any more. The next look at the page loads it again,
// unless that would throw away something typed, end a bulk run (alone.ts), or a part of the page says that it is not saved: else the browser asked "Leave site?" at every return.
doc("input", wrote);
const renew = async () => {
  if (chrome.runtime?.id || document.hidden || /^(create|tradeWith)$/.test(page().name) || writing()) return;
  const { held } = await navigator.locks.query();
  if (writing() || held?.some((l) => l.name?.startsWith("roxtra-"))) return;
  const ask = document.createEvent("BeforeUnloadEvent"); ask.initEvent("beforeunload", false, true);
  if (dispatchEvent(ask) && !ask.returnValue) location.reload();
};
doc("visibilitychange", renew); addEventListener("focus", renew); navigation.addEventListener("currententrychange", renew);
