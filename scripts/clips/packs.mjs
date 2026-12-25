// Pictures of Home in each theme pack that comes with ROXTRA, for their cards: node scripts/clips/packs.mjs [--to folder]. Each is put on the way a person does it.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { openStudio } from "./studio.mjs";
const to = process.argv[3] ?? "src/features/settings-ui/clips", studio = await openStudio({ width: 1100, height: 688, scale: 1.25 });
fs.mkdirSync(to, { recursive: true });
try {
  const settings = await studio.open({ page: "my/account", settings: { "ui.hideChat": true } }), calm = () => settings.waitForTimeout(900); // a press on something that still fades in does not count
  await settings.locator("#roxtra-panel #roxtra").click(); await calm(); await settings.locator("#nav-look").click();
  const cards = settings.locator(".pp-grid > .k-cd");
  await cards.first().waitFor({ timeout: 20_000 });
  for (const [i, id] of ["classic-2012", "midnight-red", "paper", "terminal"].entries()) {
    const shot = path.join(to, `${id}.png`), out = path.join(to, `pack-${id}.webp`);
    await calm(); await cards.nth(i).locator(".k-hit").click();
    await calm(); await settings.getByRole("button", { name: "Apply", exact: true }).click();
    await settings.locator(".pp-now", { hasText: (await cards.nth(i).locator("h3").innerText()) + " by" }).waitFor();
    const page = await studio.open({ page: "home" });
    await page.waitForFunction(() => { const seen = [...document.querySelectorAll(".sdui-game-tile img, .friends-carousel-tile img")].filter((i) => { const r = i.getBoundingClientRect(); return r.width && r.top < innerHeight && r.left < innerWidth - 60; }); return seen.length > 8 && seen.every((i) => i.complete && i.naturalWidth); }, null, { timeout: 20_000 });
    await page.waitForTimeout(800);
    await page.screenshot({ path: shot, clip: { x: 0, y: 0, width: 1084, height: 678 } }); // without the room for the scrollbar
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", shot, "-vf", "scale=720:-2:flags=lanczos", "-c:v", "libwebp", "-quality", "82", "-compression_level", "6", out]);
    fs.rmSync(shot);
    console.log(`${id}: ${Math.round(fs.statSync(out).size / 1024)} KB`);
    await page.close();
  }
} finally { await studio.close(); }
