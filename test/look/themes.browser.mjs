// The theme pack panel and the creator, without the extension around them: node test/look/themes.browser.mjs   (SHOTS=<dir> also writes pictures)
// An empty page with a made-up chrome.storage; no request leaves. Breaks if: a stranger's pack gets its CSS in without a tick, a removed part is not
// explained, Undo loses a colour, light and dark mix, another tab's theme is overwritten, or a script can press Apply.
import assert from "node:assert/strict";
import fs from "node:fs"; import path from "node:path";
import * as esbuild from "esbuild";
import { chromium } from "playwright";
import { SRC, tablesPlugin } from "../../build/plugins.mjs";
import { settingsTables } from "../../build/tables.mjs";
import { checks, press, settled, style, until } from "./page.mjs";

const HARNESS = `import { mount } from "./ui"; import { h } from "./core"; import { settingsReady, setting } from "./core/settings/store"; import { swapIn } from "./core/lock"; import { themePacks } from "./features/look/pack/panel";
const data = window.data = {}, hear = new Set(), tell = (c) => hear.forEach((f) => f(c, "local"));
window.chrome = { runtime: { id: "x", getURL: (p) => "chrome-extension://x/" + p, sendMessage: async (m) => { try { return { ok: true, value: m.type === "swap" ? await swapIn(m.data) : undefined }; } catch (e) { return { ok: false, error: String(e.message) }; } } },
  storage: { onChanged: { addListener: (f) => hear.add(f), removeListener: (f) => hear.delete(f) }, local: { get: async (k) => { if (window.broken) throw new Error("no"); return structuredClone(Object.fromEntries([].concat(k).filter((x) => x in data).map((x) => [x, data[x]]))); },
    set: async (o) => { const c = {}; for (const k in o) { c[k] = { oldValue: data[k], newValue: o[k] }; data[k] = structuredClone(o[k]); } tell(c); }, remove: async (l) => { const c = {}; for (const k of [].concat(l)) { c[k] = { oldValue: data[k] }; delete data[k]; } tell(c); } } } };
window.open2 = async (o = {}) => { await settingsReady(); document.getElementById("host")?.remove(); const host = h("div", { id: "host" }); document.body.append(host); const root = mount(host); root.box.append(themePacks({ get: setting, signal: root.signal, picture: () => "", ...o })); };`;
const js = (await esbuild.build({ stdin: { contents: HARNESS, resolveDir: SRC, loader: "ts" }, bundle: true, format: "iife", write: false, logLevel: "error", define: { __RX_TEST__: "true" }, plugins: [tablesPlugin(await settingsTables())] })).outputFiles[0].text;
const exe = process.env.CHROMIUM, browser = await chromium.launch(exe ? { executablePath: exe } : { channel: "chromium", headless: true }), errors = [], leaks = [];
async function page({ mode = "dark", embedded = false, creator = "visual", width = 1000 } = {}) {
  const p = await browser.newPage({ viewport: { width, height: 1000 } });
  p.setDefaultTimeout(5000); p.on("pageerror", (e) => errors.push(String(e))); p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await p.route("**/*", (r) => r.request().url() === "https://www.roblox.com/x" ? r.fulfill({ contentType: "text/html", body: `<!doctype html><title>x</title><body class="rbx-body ${mode}-theme" style="margin:24px;background:${mode === "dark" ? "#121215" : "#fff"}"></body>` }) : (leaks.push(r.request().url()), r.abort()));
  await p.goto("https://www.roblox.com/x"); await p.addScriptTag({ content: js });
  await p.evaluate(([c, e]) => { if (c !== "visual") window.data["roxtra.settings"] = { "theme.creatorMode": c }; return window.open2({ embedded: e }); }, [creator, embedded]);
  await p.getByText("Roblox's own look").waitFor(); return p;
}
const btn = (p, name) => p.getByRole("button", { name, exact: true }), worn = (p) => p.evaluate(() => window.data["roxtra.themePack"] ?? null), css = (p) => p.evaluate(() => window.data["roxtra.themeCss"]?.css ?? "");
/** Type a pack into the box. After an Apply the box still folds away for a moment: `folded` waits for that, or the typing lands in a box that is leaving. */
const folded = (p) => until(() => p.locator("textarea").isVisible(), false, "the box folded away", 5000);
const paste = async (p, pack) => { if (!await p.getByLabel("Theme pack", { exact: true }).last().isVisible()) await press(btn(p, "Paste a pack")); await p.locator("textarea").fill(JSON.stringify(pack)); await press(btn(p, "Look at this pack")); };
const shot = async (p, name) => { if (process.env.SHOTS) { fs.mkdirSync(process.env.SHOTS, { recursive: true }); await p.waitForTimeout(500); await p.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`), fullPage: true }); } };
const NS = "xmlns='http://www.w3.org/2000/svg'";
const PACK = { roxtraTheme: 1, name: "Mine", mode: "dark", colors: { background: "#101010", accent: "#ffee00" }, css: "h1{letter-spacing:1px}" };
const field = (p, key) => p.locator(`[data-field="${key}"]`), colour = async (p, key, hex) => { const code = field(p, key).locator("input:not([type=color]):not([type=range])"); await settled(code); await code.fill(hex); };
const part = (p, name) => p.locator(`#rx-theme-creator [data-part="${name}"]`).first();

await checks(() => browser.close(), {
  async "look, apply, undo, take off"() {
    const p = await page(); await shot(p, "themes-dark");
    await press(btn(p, "Look at Midnight Red")); await btn(p, "Apply").waitFor(); assert.equal(await worn(p), null, "looking changes nothing"); await shot(p, "themes-look");
    await btn(p, "Apply").evaluate((x) => x.click()); await p.waitForTimeout(300); assert.equal(await worn(p), null, "a script can't apply");
    await press(btn(p, "Apply")); await until(() => worn(p).then((w) => w?.source), "builtin:midnight-red", "on"); assert.match(await css(p), /--rx-accent:#c62f2f/);
    await press(btn(p, "Undo").last()); await until(() => worn(p), null, "undone"); await press(btn(p, "Look at Paper")); await press(btn(p, "Apply")); await until(() => worn(p).then((w) => w?.pack.name), "Paper", "paper"); await press(btn(p, "Take off")); await until(() => worn(p), null, "off"); await p.close();
  },
  async "a hostile pack: safe parts only, each loss explained, its CSS only with a tick and in plain sight"() {
    const p = await page();
    await paste(p, { ...PACK, name: "Bad <b>x</b>", images: { pageBackground: "https://evil.example/a.png" }, icons: { navHome: `<svg ${NS} onload='alert(1)'><script>alert(1)</script><path d='M0 0' fill='currentColor'/></svg>` }, colors: { ...PACK.colors, text: "red;}*{display:none" } });
    await press(p.getByRole("button", { name: /note/ })); await p.getByText(/pageBackground: the image must be/).waitFor(); await press(btn(p, "Apply")); await until(() => worn(p).then((w) => w?.pack.name), "Bad bx/b", "name cleaned");
    const text = await css(p), icons = [...text.matchAll(/base64,([\w+/=]+)/g)].map((m) => atob(m[1])).join(); assert.ok(!/evil|display:none|letter-spacing/.test(text) && icons && !/script|onload/.test(icons));
    await folded(p); await paste(p, PACK); await press(p.getByRole("checkbox", { name: /own CSS/ })); await press(btn(p, "Apply")); await until(async () => /@scope[^{]*\{\s*h1\{letter-spacing:1px\}/.test(await css(p)), true, "ticked"); await p.close();
    const q = await page(), fade = (o) => q.evaluate((x) => { document.getElementById("host").style.opacity = x; }, o); await paste(q, PACK); await press(q.getByRole("checkbox", { name: /own CSS/ })); await btn(q, "Apply").waitFor(); await q.waitForTimeout(500); await fade("0.8"); await btn(q, "Apply").click(); await q.waitForTimeout(400); assert.equal(await worn(q), null, "a page that fades the panel out gets no CSS on");
    await fade(""); await press(btn(q, "Apply")); await until(() => worn(q).then((w) => w?.allowCss), true, "in plain sight it does"); await q.close();
  },
  async "nonsense and a broken storage are said, nothing is written"() {
    const p = await page(); await press(btn(p, "Paste a pack")); await p.locator("textarea").fill("hello"); await press(btn(p, "Look at this pack")); await p.getByText(/not valid JSON/).waitFor(); await press(btn(p, "Close"));
    await press(btn(p, "Look at Paper")); await p.evaluate(() => { window.broken = true; }); await press(btn(p, "Apply")); await p.getByText("Couldn't save the theme pack").waitFor(); assert.equal(await worn(p), null); await p.close();
  },
  async "another tab changed the theme meanwhile"() {
    const p = await page(); await press(btn(p, "Look at Paper")); await btn(p, "Apply").waitFor();
    await p.evaluate(() => chrome.storage.local.set({ "roxtra.themePack": { pack: { roxtraTheme: 1, name: "Theirs", author: "a", version: "1", mode: "dark", colors: {}, sizes: {}, fonts: {}, images: {}, icons: {} }, source: "import", allowCss: false, revision: "z" } }));
    await press(btn(p, "Apply")); await p.getByText(/active theme changed/).waitFor(); assert.equal((await worn(p)).pack.name, "Theirs"); await p.close();
  },
  async "creator: point, pick, light and dark apart, undo, size, apply, discard twice"() {
    const p = await page(); await press(btn(p, "Create a theme")); await part(p, "topBar").waitFor(); await shot(p, "creator-dark");
    await p.waitForTimeout(400); await part(p, "topBar").hover({ position: { x: 4, y: 6 } }); await until(() => p.locator(".pc-tag").innerText(), "Top bar", "named"); await press(part(p, "topBar"), { position: { x: 4, y: 6 } });
    await colour(p, "topBar", "#2a6b3c"); await until(() => style(part(p, "topBar"), "background-color"), "rgb(42, 107, 60)", "at once"); await field(p, "topBarText").getByText(/\d:1/).waitFor(); await shot(p, "creator-part");
    await press(p.getByRole("radio", { name: "Edit dark" })); await until(() => style(part(p, "topBar"), "background-color"), "rgb(25, 26, 31)", "dark starts from Roblox's own"); await colour(p, "topBar", "#101010"); await press(btn(p, "Undo").first());
    await until(() => style(part(p, "topBar"), "background-color"), "rgb(25, 26, 31)", "undone"); await press(p.getByRole("radio", { name: "Edit light" })); await until(() => style(part(p, "topBar"), "background-color"), "rgb(42, 107, 60)", "light kept");
    await press(part(p, "panel"), { position: { x: 3, y: 3 } }); await settled(field(p, "radius")); await field(p, "radius").locator("input[type=range]").focus(); for (let i = 0; i < 6; i++) await p.keyboard.press("ArrowLeft"); await until(() => style(part(p, "panel"), "border-radius"), "2px", "corners");
    await p.getByLabel("Name", { exact: true }).fill("Forest"); await press(btn(p, "Apply to Roblox")); await until(() => worn(p).then((w) => w && [w.pack.name, w.source, w.pack.colors.topBar, w.pack.darkColors, w.pack.sizes]), ["Forest", "creator", "#2a6b3c", {}, { radius: 2 }], "saved");
    await press(part(p, "primary")); await colour(p, "accent", "#ffee00"); await field(p, "accentText").getByText(/black/i).waitFor(); await press(btn(p, "Close")); await press(btn(p, "Discard changes")); await p.getByText("Forest", { exact: true }).waitFor(); assert.equal((await worn(p)).pack.colors.accent, undefined); await p.close();
  },
  async "classic creator lists everything; the panel is calm in light and narrow windows"() {
    const p = await page({ creator: "classic", mode: "light", width: 620 }); await shot(p, "themes-light"); await press(btn(p, "Create a theme")); await p.locator("[data-field]").first().waitFor(); assert.ok(await p.locator("[data-field]").count() >= 37);
    assert.equal(await p.locator(".pc-view[data-visual]").count(), 0); await colour(p, "accent", "#c8161d"); await until(() => style(part(p, "primary"), "background-color"), "rgb(200, 22, 29)", "preview follows"); await shot(p, "creator-classic");
    const [a, c] = await Promise.all([p.locator(".pc-view").boundingBox(), p.locator(".pc-long").boundingBox()]); assert.ok(c.y >= a.y + a.height - 1, "one under the other"); await p.close();
  },
  async "an exported file comes back the same, icons too"() {
    const p = await page(); await press(btn(p, "Look at Terminal")); await press(btn(p, "Apply")); await until(() => worn(p).then((w) => !!w), true, "on"); const before = (await worn(p)).pack;
    const [d] = await Promise.all([p.waitForEvent("download"), btn(p, "Export current look").click()]), file = JSON.parse(fs.readFileSync(await d.path(), "utf8")); assert.match(file.icons.navHome.svg, /^<svg/);
    await paste(p, file); await press(btn(p, "Apply")); await until(() => worn(p).then((w) => w.source), "import", "imported"); const { css: _, ...rest } = before; const { css: __, ...now } = (await worn(p)).pack; assert.deepEqual(now, rest); await p.close();
  },
  async "no request, no error"() { assert.deepEqual([leaks, errors], [[], []]); },
});
