// Shared by this area's browser checks. Build with `node next/build.mjs --test`, then RX_OUT=dist-next-test node next/test/discover-chat/<name>.browser.mjs
// Everything is mocked: what no route answers fails and is listed in `leaks`.
import { openBrowser } from "../browser.mjs";

export const ME = 10, OTHER = 77;
const TOKENS = "<style>body.dark-theme{--color-surface-0:#121215;--color-surface-100:#191a1f;--color-surface-200:#202227;--color-content-default:#d5d7dd;--color-content-emphasis:#f7f7f8;--color-content-muted:#9a9ca3;background:#121215;color:#d5d7dd;margin:0;font:14px sans-serif}</style>";
export const doc = (body, { signedIn = true } = {}) => `<!doctype html><html><head><title>mock</title>${signedIn ? `<meta name="user-data" data-userid="${ME}" data-name="me" data-displayname="me">` : ""}${TOKENS}</head><body class="rbx-body dark-theme">${body}</body></html>`;
export const thumbs = { "https://thumbnails.roblox.com/*": { data: [] } };
export const stored = (b, key) => b.worker.evaluate(async (k) => (await chrome.storage.local.get(k))[k], key);
export const put = (b, items) => b.worker.evaluate((v) => chrome.storage.local.set(v), items);
export const until = async (what, run, ms = 10_000) => { const end = Date.now() + ms; for (;;) { const v = await run(); if (v) return v; if (Date.now() > end) throw new Error(`Never happened: ${what}`); await new Promise((r) => setTimeout(r, 50)); } };
/** Until it is fully faded in: the kit ignores a press or Enter on something half visible. */
export const shown = (at) => until("fully shown", () => at.evaluate((e) => { let o = 1; for (let x = e; x; x = x.assignedSlot ?? x.parentElement ?? x.getRootNode().host) o *= Number(getComputedStyle(x).opacity); return o > 0.99; }));
/** A new install opens the settings, in a tab over ours or IN an empty tab that is already there. Close it before the first `newPage()`: a covered
 *  tab starts nothing, and a tab of ours that it took over would be closed with it. A busy PC may need many seconds. */
export const closeWelcome = async (ctx) => { for (let i = 0; i < 200; i++) { const p = ctx.pages().find((x) => /^chrome-extension:.*options\.html/.test(x.url())); if (p) { await p.close(); return; } await new Promise((r) => setTimeout(r, 100)); } };
/** Press a button of the kit's confirm window, until it is gone. On a busy PC the kit may forget a press that reached it late, on purpose. */
export const answer = async (ask, name) => {
  for (let i = 0; i < 6; i++) { await ask.getByRole("button", { name, exact: true }).click({ timeout: 4000 }).catch(() => {}); if (await ask.waitFor({ state: "detached", timeout: 2000 }).then(() => true, () => false)) return; }
  throw new Error(`The confirm window is still there after "${name}"`);
};
/** Steps that don't end the script: a step that stops is a FAIL, open windows are closed, and the next one starts. `page()`: the page in use. */
export const steps = (check, page = () => null) => async (what, run) => {
  try { await run(); } catch (e) {
    check(`${what}: ran to its end`, false, String(e?.stack ?? e).split("\n").slice(0, 14).join("\n"));
    const p = page(); if (p && !p.isClosed()) { for (let i = 0; i < 3; i++) await p.keyboard.press("Escape").catch(() => {}); await p.mouse.move(5, 5).catch(() => {}); await p.waitForTimeout(600); }
  }
};
/** Runs one script and says what failed. `body(b, check, step)`. */
export async function run(name, settings, body) {
  const b = await openBrowser({ settings }), bad = [];
  b.ctx.setDefaultTimeout(10_000); await closeWelcome(b.ctx);
  const check = (what, ok, more = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${what}`, ok ? "" : more); if (!ok) bad.push(what); };
  const step = steps(check, () => b.ctx.pages().at(-1)); // the page opened last
  try { await body(b, check, step); const writes = b.leaks.filter((l) => !/^(GET|OPTIONS) /.test(l)), errors = b.errors.filter((e) => !/Failed to load resource|ERR_FAILED|CORS/i.test(e)); // other areas ask for things nobody mocked here: refused, listed
    check("nothing else was sent", writes.length === 0, writes); check("no errors on the page", errors.length === 0, errors); for (const l of new Set(b.leaks)) console.log(`  not mocked: ${l}`); } catch (e) { check(`${name} ran to its end`, false, e); } finally { await b.close(); }
  console.log(bad.length ? `${name}: ${bad.length} failed` : `${name}: all passed`);
  process.exitCode = bad.length ? 1 : 0;
}
