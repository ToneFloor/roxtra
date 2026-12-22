// How the old browser scripts of this area press the new controls. Everything waits until a thing is fully faded in: the kit ignores a press on something half visible.
import { shown, until } from "../discover-chat/world.mjs";
export { answer, closeWelcome, put, run, shown, steps, stored, until } from "../discover-chat/world.mjs";

const plain = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const press = async (at, o) => { await at.waitFor(); await shown(at); await at.click(o); };
/** `check` for two values that must be the same. */
export const sameAs = (check) => (what, got, want) => check(what, JSON.stringify(got) === JSON.stringify(want), `\n    got  ${JSON.stringify(got)}\n    want ${JSON.stringify(want)}`);
/** The window on top. A closing one loses `open` at once, although it still fades. */
export const win = (page) => page.locator("dialog[open]").last();
export const noWindow = (page) => until("the window closes", async () => (await page.locator("dialog[open]").count()) === 0);
/** A drop-down of the kit: its button is named "<label>: <chosen>". `choice` is the exact text of the option. */
export const picked = async (scope, label) => ((await scope.getByRole("button", { name: new RegExp(`^${plain(label)}: `) }).getAttribute("aria-label")) ?? "").slice(label.length + 2);
export async function pick(page, scope, label, choice) {
  await press(scope.getByRole("button", { name: new RegExp(`^${plain(label)}: `) }));
  await press(page.getByRole("listbox", { name: label, exact: true }).getByRole("option", { name: new RegExp(`^${plain(choice)}`) }).first());
  await until(`${label}: ${choice}`, async () => (await picked(scope, label)) === choice);
}
/** A switch or tick box. Waits until the change is stored. */
export async function flip(scope, label, on, role = "switch") {
  const at = scope.getByRole(role, { name: label, exact: true });
  await at.waitFor();
  if ((await at.getAttribute("aria-checked")) !== String(on)) await press(at);
  await until(`${label}: ${on}`, async () => (await at.getAttribute("aria-checked")) === String(on) && (await at.getAttribute("aria-busy")) !== "true");
}
/** The colours people see: see-through ones are laid over what is behind them. [r, g, b, a], 0 to 255 (a: 0 to 1). */
export const colours = (at) => at.evaluate((el) => {
  const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (css) => { c.canvas.width = c.canvas.height = 1; c.fillStyle = css; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const over = (a, b) => { const o = a[3] + b[3] * (1 - a[3]); return o ? [0, 1, 2].map((i) => Math.round((a[i] * a[3] + b[i] * b[3] * (1 - a[3])) / o)).concat(o) : [0, 0, 0, 0]; };
  let back = [0, 0, 0, 0];
  for (let x = el; x && back[3] < 1; x = x.assignedSlot ?? x.parentElement ?? x.getRootNode().host) back = over(back, rgba(getComputedStyle(x).backgroundColor));
  return { back, text: over(rgba(getComputedStyle(el).color), back) };
});
/** Drags one element onto another with the real mouse: `to` is a point inside the target. */
export async function dragGrip(page, from, onto, dy = 0) {
  await onto.scrollIntoViewIfNeeded(); await from.scrollIntoViewIfNeeded(); await shown(from);
  const a = await from.boundingBox(), b = await onto.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, (a.y + b.y) / 2, { steps: 6 });
  await page.mouse.move(a.x + a.width / 2, b.y + b.height / 2 + dy, { steps: 6 });
  await page.mouse.up();
}
/** A table of the kit. Only rows on screen are drawn, in no fixed order in the page, so it is brought into view and read from top to bottom. While one view replaces another both are there: the last is the new one. */
export const table = (scope, label) => {
  const at = scope.getByRole("table", { name: label, exact: true }).last();
  return { at,
    /** How many rows it holds, drawn or not. -1: no table. */
    count: async () => ((await at.count()) ? Number(await at.getAttribute("aria-rowcount")) - 1 : -1),
    heads: async () => (await at.getByRole("columnheader").allTextContents()).map((x) => x.trim()),
    rows: () => at.evaluate(async (t) => {
      t.scrollIntoView({ block: "center", behavior: "instant" });
      for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
      return [...t.querySelectorAll(".k-rw")].filter((r) => !r.closest("[data-rx-leaving]")).map((r) => [r.getBoundingClientRect().top, [...r.querySelectorAll("[role=cell]")].map((c) => c.textContent.trim())]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    }) };
};
/** The options of a drop-down, read, then closed by picking the one that was chosen. */
export async function choices(page, scope, label) {
  await press(scope.getByRole("button", { name: new RegExp(`^${plain(label)}: `) }));
  const list = page.getByRole("listbox", { name: label, exact: true });
  await list.waitFor();
  const all = await list.getByRole("option").locator(".k-tx").allTextContents();
  await press(list.locator("[role=option][aria-selected=true]")); // the chosen one again: nothing changes
  await until("the list closes", async () => (await list.count()) === 0);
  return all;
}
/** Everything a view says, also when it is drawn in a shadow root of its own. */
export const words = (at) => at.evaluate((e) => (e.shadowRoot ? [...e.shadowRoot.children].map((x) => x.innerText ?? "").join("\n") : e.innerText).replace(/[ \t\u00a0]+/g, " "));
