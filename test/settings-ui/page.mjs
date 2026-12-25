// Presses and reads of the settings page, for the browser scripts here and for the old test/e2e-*.mjs. It is the page a user has: the kit
// ignores what a script makes up, and what is still fading in, so these wait for that and then press for real.
import { load } from "../kit.mjs";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Ask until it is right, then give the answer. Gives the last answer after `ms`: the check that follows says what is wrong. */
export async function until(get, right = Boolean, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) { const v = await get(); if (right(v) || Date.now() > end) return v; await sleep(25); }
}
export const { SETTINGS } = await load("core/settings/registry.ts"), { SECTIONS, HIGHLIGHTS, addressOf } = await load("features/settings-ui/sections.ts");
const byId = new Map(SETTINGS.map((s) => [s.id, s]));
/** Where a setting stands: its section, its group's address, and the setting it is folded under (itself, when it is none of the options). */
export function placeOf(id) {
  let top = byId.get(id);
  while (top?.parent) top = byId.get(top.parent);
  for (const s of SECTIONS) for (const g of s.groups) if (g.ids.split(" ").includes(top?.id)) return { section: s.key, group: addressOf(s, g), top: top.id };
  throw new Error(`${id} stands nowhere`);
}

const line = (x) => String(x).replace(/\s+/g, " ").trim().slice(0, 700);
/**
 * What a script says. A check that fails says why, on one line; a check that passes says only its name. `part` runs steps that belong
 * together: when one stops, that is a failure, `tidy` puts the page back to a known state, and the next part still runs.
 * All failures stand together at the end, so a log that was cut still shows them.
 */
export function report() {
  const bad = []; let good = 0;
  const fail = (text) => { bad.push(text); console.log(`FAIL  ${text}`); };
  return {
    check(name, ok, extra = "") { if (ok) { good++; console.log(`PASS  ${name}`); } else fail(`${name}${extra ? `: ${line(extra)}` : ""}`); },
    async part(name, go, tidy) {
      try { await go(); } catch (e) {
        const at = String(e?.stack ?? "").split("\n").find((l) => /e2e-[\w-]+\.mjs:\d+/.test(l));
        fail(`${name} stopped: ${line(e?.message ?? e)} ${at ? at.trim() : ""}`);
        try { await tidy?.(); } catch (err) { console.log(`      couldn't tidy up after "${name}": ${line(err?.message ?? err)}`); }
      }
    },
    /** The last lines, and the exit code. */
    end() {
      console.log(`\n${good} passed, ${bad.length} failed`);
      for (const b of bad) console.log(`  FAIL  ${b}`);
      console.log(bad.length ? "\nSOME FAILED" : "\nALL PASS");
      return bad.length ? 1 : 0;
    },
  };
}
/**
 * Wait until nothing fades or slides any more. The kit refuses a press on what is less than half visible, and a key press does not wait
 * by itself. What runs on and on (a spinner) does not count.
 */
export async function still(p) {
  const moving = () => p.evaluate(() => {
    const roots = (r) => [r, ...[...r.querySelectorAll("*")].flatMap((e) => e.shadowRoot ? roots(e.shadowRoot) : [])];
    const all = roots(document);
    if (all.some((r) => r.querySelector(".packs[aria-busy]"))) return 1; // the rows below move down when the theme packs are there
    return all.flatMap((r) => r.getAnimations()).filter((a) => a.playState === "running" && Number(a.effect?.getComputedTiming().endTime) < 3000).length;
  });
  await sleep(50); // a part that loads first starts to move a moment later
  for (let quiet = 0, end = Date.now() + 4000; quiet < 2 && Date.now() < end; await sleep(40)) quiet = await moving() ? 0 : quiet + 1;
}
/** Open a section ("games"), or "start", "changed", "manage", and wait until it is all there. */
export async function go(p, to) { await p.click(`#nav-${to}`); await still(p); }
/** Go to where a setting stands, and unfold what hides it there. */
export async function show(p, id) {
  const { section, group, top } = placeOf(id);
  await go(p, section);
  if (!await row(p, top).isVisible()) { await p.locator(`.grp[data-group="${group}"] .rest-b`).click(); await still(p); }
  if (!await row(p, id).isVisible()) { await row(p, top, " .fold").click(); await still(p); }
}
/** Choose a file like a person does. The page believes only the browser's own change event. */
export async function putFile(p, file) {
  await p.locator("#file").waitFor({ state: "attached" });
  const cd = await p.context().newCDPSession(p);
  const { result } = await cd.send("Runtime.evaluate", { expression: `(() => { const find = (root) => { const hit = root.querySelector("#file"); if (hit) return hit; for (const e of root.querySelectorAll("*")) { const inner = e.shadowRoot && find(e.shadowRoot); if (inner) return inner; } return null; }; return find(document); })()` });
  if (!result.objectId) throw new Error("no place to put a file");
  await cd.send("DOM.setFileInputFiles", { objectId: result.objectId, files: [file] });
  await cd.detach();
}

/** A new install opens the settings in a tab of its own, over ours: a covered tab draws no frames. */
export async function closeInstallTab(ctx) {
  for (let i = 0, t; i < 80 && !t; i++) { t = ctx.pages().find((p) => /options\.html/.test(p.url())); await (t ? t.close() : sleep(100)); }
}
export const row = (p, id, more = "") => p.locator(`.row[data-id="${id}"]${more}`);
export const sw = (p, id) => row(p, id, " [role=switch]");
export const isOn = async (p, id) => await sw(p, id).getAttribute("aria-checked") === "true";
export const slider = (p, id) => row(p, id, " input[type=range]");
export const picker = (p, id) => row(p, id, " [aria-haspopup=listbox]");
/** Inside the page's own roots `document.activeElement` is only the host. */
export const focused = (l) => l.evaluate((el) => el.getRootNode().activeElement === el);
export const shownRows = (p) => p.locator(".row").evaluateAll((list) => list.filter((r) => r.checkVisibility()).length);

const options = (p) => p.locator("[role=listbox] [role=option]");
async function opened(p) { await options(p).first().waitFor(); await sleep(300); }
const closed = (p) => until(() => options(p).count(), (n) => n === 0);
/** Pick a value with the mouse. */
export async function choose(p, id, value) {
  const at = SETTINGS.find((o) => o.id === id).choices.findIndex((c) => c.value === value);
  if (at < 0) throw new Error(`${id} has no ${value}`);
  await picker(p, id).click(); await opened(p);
  await options(p).nth(at).click(); await closed(p);
}
/** Pick the value next to the current one with the keyboard: the arrow opens the list, moves once, Enter takes it. */
export async function arrow(p, key) {
  await p.keyboard.press(key); await opened(p);
  await p.keyboard.press(key); await p.keyboard.press("Enter"); await closed(p);
}
/** The question before everything is reset. */
export async function sayReset(p) {
  await p.locator("dialog[role=alertdialog]").getByRole("button", { name: "Reset", exact: true }).click(); // asleep for half a second: click() waits
  await p.locator("dialog[role=alertdialog]").waitFor({ state: "detached" });
}
export const undoButton = (p) => p.getByRole("button", { name: "Undo", exact: true });
/** There is one offer at a time. The last one may still be fading out. */
export async function undo(p) { await until(() => undoButton(p).count(), (n) => n === 1, 10_000); await still(p); await undoButton(p).click(); }
export async function closeImport(p) { await p.locator("#imp-close").click(); await p.locator("#imp").waitFor({ state: "detached" }); }
/** Type a search and wait for its answer: the page waits 120 ms for the next letter. */
export async function search(p, q) {
  await p.fill("#q", q);
  if (q) await p.locator("h1", { hasText: "Search results" }).waitFor();
  await sleep(200); // the pause for the next letter
  await still(p);
}
/** "Your changes" as a number. The rolling digits beside it are for the eye only. */
export const changedCount = async (p) => Number(await p.locator("#nav-changed .ct .sr").textContent());
