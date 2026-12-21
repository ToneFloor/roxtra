// Presses and reads of the settings page, for the browser scripts here and for the old test/e2e-*.mjs. It is the page a user has: the kit
// ignores what a script makes up, and what is still fading in, so these wait for that and then press for real.
import { load } from "../kit.mjs";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Ask until it is right, then give the answer. Gives the last answer after `ms`: the check that follows says what is wrong. */
export async function until(get, right = Boolean, ms = 5000) {
  const end = Date.now() + ms;
  for (;;) { const v = await get(); if (right(v) || Date.now() > end) return v; await sleep(25); }
}
export const { SETTINGS } = await load("core/settings/registry.ts");

/** A new install opens the settings in a tab of its own, over ours: a covered tab draws no frames. */
export async function closeInstallTab(ctx) {
  for (let i = 0, t; i < 80 && !t; i++) { t = ctx.pages().find((p) => /options\.html/.test(p.url())); await (t ? t.close() : sleep(100)); }
}
export const row = (p, id, more = "") => p.locator(`.row[data-id="${id}"]${more}`);
export const sw = (p, id) => row(p, id, " [role=switch]");
export const isOn = async (p, id) => await sw(p, id).getAttribute("aria-checked") === "true";
export const slider = (p, id) => row(p, id, " input[type=range]");
export const picker = (p, id) => row(p, id, " [aria-haspopup=listbox]");
export const tab = (p, name) => p.locator("#tabs").getByRole("button", { name, exact: true }).click();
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
/** The question before a reset. */
export async function sayReset(p) {
  await p.locator("dialog[role=alertdialog]").getByRole("button", { name: "Reset", exact: true }).click(); // asleep for half a second: click() waits
  await p.locator("dialog[role=alertdialog]").waitFor({ state: "detached" });
}
export const undoButton = (p) => p.getByRole("button", { name: "Undo", exact: true });
/** There is one offer at a time. The last one may still be fading out. */
export async function undo(p) { await until(() => undoButton(p).count(), (n) => n === 1); await sleep(300); await undoButton(p).click(); }
export async function closeImport(p) { await p.locator("#imp-close").click(); await p.locator("#imp").waitFor({ state: "detached" }); }
/** Type a search and wait for its answer: the page waits 120 ms for the next letter. */
export async function search(p, q) {
  await p.fill("#q", q);
  if (q) await p.locator("h1", { hasText: "Search results" }).waitFor();
  await sleep(300);
}
/** "Your changes" as a number. The rolling digits beside it are for the eye only. */
export const changedCount = async (p) => Number(await p.locator("#nav-changed .ct .sr").textContent());
