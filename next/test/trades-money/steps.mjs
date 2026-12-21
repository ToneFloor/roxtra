// How the old browser scripts of this area (test/e2e-*.mjs) work the new kit. Playwright's own selectors look into open shadow roots, which
// the --test build has; document.querySelector does not. The kit refuses a press on something that is still fading, hence `whole`.

/** Ask again until `test` likes the answer. Gives the last answer either way: the check after it says what is wrong. */
export async function soon(get, test, ms = 8000) {
  let got;
  for (const end = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 60))) {
    try { got = await get(); if (test(got)) return got; } catch (e) { got = undefined; if (Date.now() > end) console.log(`    (${e.message.split("\n")[0]})`); }
    if (Date.now() > end) return got;
  }
}
const opacity = (loc) => loc.evaluate((el) => { let o = 1; for (let e = el; e; e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) o *= Number(getComputedStyle(e).opacity); return o; });
/** Wait until it is there and has faded in. */
export async function whole(loc, ms = 8000) { await loc.waitFor({ timeout: ms }); await soon(() => opacity(loc), (o) => o > 0.99, ms); return loc; }
/** A real press, by a person who can see it. Waits out the half second in which a confirm button sleeps. */
export async function press(loc, ms = 8000) { await whole(loc, ms); await loc.click({ timeout: ms }); }

/** The kit's select: its button inside `scope`, then the choice. The choices open in a layer of their own. */
export async function choose(page, scope, label, option) {
  await press(scope.getByRole("button", { name: label }).first());
  const it = page.getByRole("option", { name: option, exact: true });
  await press(it);
  await it.waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
}
/** The words of the tip on screen, or null. One that is fading out is `inert` and does not count. */
export const tipText = async (page) => { const t = page.locator(".k-tip:not([inert])"); return await t.count() ? (await t.last().innerText()).trim() : null; };
/** Point at `loc` and read its tip. null: none came. Moves away first, so an older tip is never read. */
export async function tipOn(page, loc, ms = 4000) {
  await page.mouse.move(2, 2); await soon(() => tipText(page), (t) => t === null, 2000);
  await loc.hover(); return (await soon(() => tipText(page), (t) => !!t, ms)) ?? null;
}
/** Text with every run of white space as one space. */
export const flat = async (loc) => (await loc.innerText()).replace(/\s+/g, " ").trim();
/** Tick or untick one of the kit's boxes, by a press like a person's. */
export async function tick(scope, name, on = true) {
  const box = scope.getByRole("checkbox", { name });
  await box.first().waitFor({ state: "attached" });
  if (await box.first().isChecked() !== on) await box.first().click();
  return soon(() => box.first().isChecked(), (v) => v === on, 3000);
}
/** A date into one of the kit's date boxes, typed like a person does: the kit takes no input that a script made. "" empties it. */
export async function typeDate(page, input, day) {
  await input.focus();
  if (!day) { await page.keyboard.press("Backspace"); return; }
  const [year, month, date] = day.split("-"), order = await page.evaluate(() => new Intl.DateTimeFormat().formatToParts(new Date()).map((p) => p.type).filter((t) => /day|month|year/.test(t)));
  for (const part of order) { await page.keyboard.type({ year, month, day: date }[part], { delay: 30 }); if (part === "year") await page.keyboard.press("ArrowRight"); }
}
