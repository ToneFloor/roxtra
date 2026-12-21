// Dev only, never shipped. The kit's demo page and its pictures.
//   node next/test/ui/demo.mjs            serve it: http://localhost:8123/?theme=dark|light|forest&view=settings|servers|accounts
//   node next/test/ui/demo.mjs --shots    write docs/rewrite/shots/*.png and fail on any console error
import * as esbuild from "esbuild";
import { tablesPlugin } from "../../build/plugins.mjs";
import { settingsTables } from "../../build/tables.mjs";
import fs from "node:fs"; import http from "node:http"; import path from "node:path"; import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "../../..");
export async function serve(port = 0) {
  const out = await esbuild.build({ entryPoints: [path.join(here, "demo/main.ts")], bundle: true, write: false, format: "esm", target: "es2022", sourcemap: "inline", plugins: [tablesPlugin(await settingsTables())] });
  const files = { "/main.js": ["text/javascript", out.outputFiles[0].contents], "/Inter.woff2": ["font/woff2", fs.readFileSync(path.join(root, "src/options/settings-assets/Inter.woff2"))], "/": ["text/html", `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ROXTRA kit</title><link rel="icon" href="data:,"></head><body><script type="module" src="main.js"></script></body></html>`] };
  const s = http.createServer((q, r) => { const f = files[new URL(q.url, "http://x").pathname]; r.writeHead(f ? 200 : 404, { "content-type": f?.[0] ?? "text/plain" }); r.end(f?.[1]); });
  await new Promise((ok) => s.listen(port, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${s.address().port}/`, close: () => s.close() };
}
export async function browser() {
  const { chromium } = await import("playwright");
  const exe = process.env.CHROME ?? (fs.existsSync("/usr/bin/chromium") ? "/usr/bin/chromium" : null);
  return chromium.launch(exe ? { executablePath: exe } : { channel: "chromium" }); // the full browser: the cut-down headless one crashes on some PCs
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv.includes("--shots")) console.log((await serve(8123)).url);
  else {
    const s = await serve(), b = await browser(), dir = path.join(root, "docs/rewrite/shots"), bad = [];
    fs.mkdirSync(dir, { recursive: true });
    const shots = [["kit-dark", "theme=dark", true], ["kit-light", "theme=light", true], ["kit-forest", "theme=forest", true], ["settings-dark", "view=settings"], ["settings-light", "view=settings&theme=light"], ["servers-dark", "view=servers"], ["servers-light", "view=servers&theme=light"], ["confirm-dark", "view=question"], ["confirm-light", "view=question&theme=light"], ["accounts-dark", "view=accounts"], ["accounts-light", "view=accounts&theme=light"]];
    await Promise.all(shots.map(async ([name, query, full]) => {
      const p = await b.newPage({ viewport: { width: 1280, height: 860 } });
      p.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") bad.push(`${name}: ${m.text()}`); });
      p.on("pageerror", (e) => bad.push(`${name}: ${e.message}`));
      await p.goto(`${s.url}?${query}`); await p.waitForSelector("html[data-ready]"); await p.evaluate(() => document.fonts.ready); if (full) await p.setViewportSize({ width: 1280, height: await p.evaluate(() => document.documentElement.scrollHeight) }); await p.waitForTimeout(800);
      await p.screenshot({ path: path.join(dir, `${name}.png`) });
      await p.close();
    }));
    await b.close(); s.close();
    console.log(bad.length ? `FAIL\n${bad.join("\n")}` : `PASS  ${shots.length} pictures, no console errors`);
    process.exit(bad.length ? 1 : 0);
  }
}
