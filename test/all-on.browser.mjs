// Every setting on at once, on every page: node build.mjs --test && RX_OUT=dist-test node test/all-on.browser.mjs [part of a page's name]
//   PART=1/3: a third of the pages (GitHub runs three side by side by itself). SHOTS=folder: pictures. LIST=1: also what was not mocked. SIZES=882x593,1280: other window sizes.
// Breaks if: two features draw on one spot, one covers a control or a text of Roblox's, something stands there twice or outside the window, a page scrolls
// sideways because of us, a feature fails beside the others, or something of ours stays after everything is switched off.
import { spawn } from "node:child_process";
import fs from "node:fs";
import { openBrowser } from "./browser.mjs";
import { audit } from "./all-on/audit.mjs";
import { pages, stored } from "./all-on/pages.mjs";
import { load } from "./kit.mjs";
import { closeWelcome, store } from "./look/page.mjs";
import { SETTINGS } from "./settings-ui/page.mjs";
import { ROLIMONS } from "./trades-money/world.mjs";

const PIC = (c) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${c}"/></svg>`)}`;
/** The most visible choice of everything that is not a switch. */
const CHOICES = {
  "theme.roundness": "round", "theme.font": "verdana", "ui.dateFormat": "mmmm d, yyyy", "layout.width": 110, "theme.creatorMode": "visual", "theme.scrollbar": "custom", "theme.scrollbarWidth": 16,
  "theme.favicon": PIC("#e0457b"), "theme.logo": PIC("#4a6fa5"), "theme.background": PIC("#3b5"), "theme.backgroundDim": 60, "theme.backgroundBlur": 4, "bar.ageTheme": "kids", "bar.ageBadge": "text", "bar.ageBadgeText": "Builder",
  "list.cardSize": "large", "streamer.preset": "off", "plus.tier": "10", "plus.showFor": "always", "trades.level": "expert", "money.mode": "buy", "money.style": "italic", "ui.robuxPrecision": "full", "bar.groupFundsIds": "609",
  "home.friendsOrder": "game,studio,online,offline", "home.width": "wide", "servers.joinMode": "closest", "home.rows": "1", "home.greetingSource": "both", "home.greetingMine": "Welcome back to the workshop", "notify.friendEvents": "both",
};
const switches = SETTINGS.filter((s) => s.type === "toggle").map((s) => s.id), all = (on) => Object.fromEntries(switches.map((id) => [id, on]));
/** Two rounds, because some switches hide or replace what others draw. "all": really everything. "seen": without those, so that the rest is there to clash. */
const HIDES = /^(hide\.|ui\.hide|bar\.sidebar(Hidden|Tiny)|bar\.hidePlus|home\.hideTitle|chat\.noBadges|discover\.simple|catalog\.hideOwned|inventory\.redesign|avatar\.studio$|theme\.amoled|perf\.|retro\.)/;
const ROUNDS = {
  all: { ...CHOICES, ...all(true), "presence.studio": false, "look.style": "stage", "look.accent": "pink", "look.menu": "top" },
  seen: { ...CHOICES, ...all(true), ...Object.fromEntries(switches.filter((id) => HIDES.test(id)).map((id) => [id, false])), "presence.offline": false, "home.rows": "wrap", "theme.background": "", "theme.roundness": "square", "streamer.preset": "streaming", "look.style": "daylight", "look.accent": "gold", "look.menu": "top" },
};
const OFF = { ...Object.fromEntries(SETTINGS.map((s) => [s.id, s.default])), ...all(false), "plus.tier": "off", "search.shortcut": "off", "home.greetingSource": "none" };
/** Round "seen" wears a theme pack over the look, round "all" none. */
const T = await load("features/look/pack/pack.shared.ts"), PACK = T.validatePack({ roxtraTheme: 1, name: "Mine", author: "me", version: "1.0", mode: "light", colors: { background: "#ffeedd", accent: "#112299" } }, { svg: () => null }).pack;
const WORN = { "roxtra.themePack": { pack: PACK, source: "import", allowCss: false, revision: "m" }, "roxtra.themeCss": T.storedCss(PACK, false) };
/** With everything in the top bar at 1141 px, Roblox's own search box is squeezed to 8 px, narrower than its padding: the button beside it touches it. */
const SQUEEZED = /#rx-ps-btn .* on #navbar-search-input .* by [1-4]x/;
const SIZES = (process.env.SIZES ?? "882x593,1141,1280,1920").split(",").map((s) => s.split("x").map(Number)), SHOTS = process.env.SHOTS ?? (process.env.CI ? "test/shots/all-on" : ""), only = process.argv[2] ?? "";

const bare = (b) => b.worker.evaluate((keys) => chrome.storage.local.remove(keys), Object.keys(WORN));
async function part(list) {
  const b = await openBrowser(), bad = [];
  try {
    b.ctx.setDefaultTimeout(8000);
    await closeWelcome(b.ctx); await store(b, stored);
    await b.ctx.route("https://api.rolimons.com/**", (r) => r.fulfill({ contentType: "application/json", body: JSON.stringify({ success: true, item_count: 3, items: ROLIMONS }) }));
    for (const { name, at: address, html, routes, back, states = [["", null]], known = [] } of list) for (const [round, settings] of Object.entries(ROUNDS)) {
      const label = `${name} (${round})`, said = new Map(), t = Date.now(); // each fault once, with where it was seen
      const fail = (what, where = "") => { if (![...known, SQUEEZED].some((k) => k.test(what))) said.set(what, [...(said.get(what) ?? []), where]); };
      let p;
      try {
        await b.set(OFF); await bare(b); b.errors.length = 0;
        p = await b.page(address, html, routes); await p.evaluate(audit); await p.evaluate(() => rxAll.quiet(700)); // the marketplace draws its filter row after 600 ms, as Roblox does
        const before = await p.evaluate(() => rxAll.native()), scrolls = {};
        for (const [width, height = 900] of SIZES) { await p.setViewportSize({ width, height }); scrolls[width] = await p.evaluate(() => rxAll.sideways()); for (const f of await p.evaluate(() => rxAll.look().faults)) if (/top bar/.test(f)) fail(`without us: ${f}`); }
        await p.close();

        if (round === "seen") await store(b, WORN);
        await b.set(settings);
        p = await b.page(address, html, routes); await p.evaluate(audit);
        await p.evaluate(() => rxAll.quiet(900));
        for (const [state, go] of states) {
          if (go) { await go(p); await p.evaluate(() => rxAll.quiet(700)); }
          for (const mode of ["dark", "light"]) {
            await p.evaluate((m) => { document.body.classList.remove("dark-theme", "light-theme"); document.body.classList.add(`${m}-theme`); }, mode);
            for (const [width, height = 900] of mode === "dark" ? SIZES : [...SIZES].reverse()) {
              await p.setViewportSize({ width, height }); await p.evaluate(() => rxAll.quiet(250));
              const r = await p.evaluate(() => rxAll.look()), at = `${state} ${width} ${mode}`.trim();
              if (r.sideways > Math.max(scrolls[width], 0)) fail(`scrolls sideways by ${r.sideways} px (without us ${scrolls[width]}): ${r.wide}`, at);
              for (const f of r.faults) fail(f.replace(/ at -?\d+\.\.-?\d+$/, ""), at);
              if (!r.ours) fail("nothing of ours is there", at);
              if (SHOTS && (mode === "dark" ? width !== 1920 : width === 1280)) { fs.mkdirSync(SHOTS, { recursive: true }); await p.evaluate(() => scrollTo(0, 0)); await p.screenshot({ path: `${SHOTS}/${`${name}-${round}${state && `-${state}`}-${width}-${mode}`.replace(/[^\w-]+/g, "-")}.png`, fullPage: true }); }
            }
          }
        }
        await back?.(p); await b.set(OFF); await bare(b); await p.evaluate(() => rxAll.quiet(900));
        for (const f of await p.evaluate((was) => rxAll.left(was), before)) fail(`stays after switching off: ${f}`);
      } catch (e) { fail(`stopped at line ${/all-on\.browser\.mjs:(\d+)/.exec(e?.stack)?.[1]}: ${String(e?.message ?? e).split("\n").slice(0, 3).join(" ")}`); }
      for (const e of new Set(b.errors)) if (!/Failed to load resource|net::ERR_/.test(e.split("\n")[0]) || /^\[ROXTRA\]/.test(e)) fail(`console: ${e.slice(0, 300).replace(/\s+/g, " ")}`);
      await p?.close().catch(() => {});
      for (const [what, where] of said) { bad.push(what); console.log(`FAIL ${label}: ${what}${where[0] ? `  [${where.slice(0, 3).join(", ")}${where.length > 3 ? `, and ${where.length - 3} more` : ""}]` : ""}`); }
      console.log(`${said.size ? "    " : "PASS"} ${label} ${((Date.now() - t) / 1000).toFixed(0)} s`);
    }
    if (process.env.LIST) for (const l of new Set(b.leaks)) console.log(`  not mocked: ${l}`);
    return bad;
  } finally {
    await b.close();
  }
}

const list = pages.filter((p) => p.name.includes(only)), [n, of] = (process.env.PART ?? "").split("/").map(Number);
if (process.env.CI && !of) { // three browsers side by side: one after the other takes too long for GitHub's limit
  const codes = await Promise.all([1, 2, 3].map((i) => new Promise((done) => { spawn(process.execPath, process.argv.slice(1), { env: { ...process.env, PART: `${i}/3` }, stdio: "inherit" }).on("exit", done); })));
  process.exitCode = codes.some((c) => c !== 0) ? 1 : 0;
} else {
  const bad = await part(of ? list.filter((_, i) => i % of === n - 1) : list);
  console.log(bad.length ? `FAIL all-on: ${bad.length} clashes` : `PASS all-on: ${list.length} pages, ${switches.length} switches`);
  process.exitCode = bad.length ? 1 : 0;
}
