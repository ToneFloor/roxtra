// Turning the avatar and moving the camera, with a real mouse, read from the pictures: the avatar wears a red box in front of its face, and hangs before a striped background.
//   node build.mjs --test && RX_OUT=dist-test node test/avatar-editor/turn.browser.mjs
// Breaks if: a left drag moves the background or turns the wrong way, a right drag doesn't move the camera or goes the wrong way, Reset view leaves something, the turn is lost
// with a new item or gets into the profile picture, the avatar looks past the camera, or the hint stays after the first drag.
import fs from "node:fs";
import path from "node:path";
import { checks, HAT, openEditorPage, ready, until } from "./mocks.mjs";

const SHOTS = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(SHOTS, { recursive: true });
const b = await openEditorPage({ bg: 300 });
try { await checks("turning", b, async (check) => {
  const lab = await b.ctx.newPage(); await lab.setViewportSize({ width: 640, height: 360 }); await lab.setContent('<body style="margin:0;height:360px;background:repeating-linear-gradient(60deg,#2a7 0 20px,#175 20px 50px)">');
  const picture = await lab.screenshot(), file = (id, body) => b.ctx.route(new RegExp(`^https://(c0\\.rbxcdn|contentdelivery\\.roblox)\\.com/${id}$`), (r) => r.fulfill({ headers: { "access-control-allow-origin": "*" }, body }));
  await file(300, '<roblox version="4"><Item class="StringValue" referent="A"><Properties><string name="Name">ImageId</string><string name="Value">rbxassetid://301</string></Properties></Item></roblox>'); await file(301, picture); await file(101, HAT("Cool Cap", 4294901760, 1.2));
  const page = await b.open(), f = await ready(page), canvas = f.locator(".canvas"), centre = f.getByRole("button", { name: "Reset view" }), status = f.locator(".status");
  await until("3D", () => f.evaluate(() => performance.getEntriesByName("rx-avatar-shown").length > 0), 45_000); await page.waitForTimeout(1500);

  const mid = await canvas.boundingBox(), x0 = mid.x + mid.width / 2, y0 = mid.y + mid.height / 2;
  /** The view without what lies on it. */
  const look = async (name) => { await page.waitForTimeout(500); const png = await page.screenshot({ clip: mid, style: ".over,.status,.centre{visibility:hidden!important}" }); if (name) fs.writeFileSync(path.join(SHOTS, `turn-${name}.png`), png); return png.toString("base64"); };
  /** Where the red box is, from the middle of the view, and how much changed between two pictures: in all, and of the background beside the avatar. */
  const read = (now, was = now) => lab.evaluate(async (all) => {
    const [p, q] = await Promise.all(all.map(async (s) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext("2d"); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height); }));
    let n = 0, x = 0, y = 0, any = 0, back = 0, of = 0;
    for (let i = 0; i < p.data.length; i += 4) {
      const px = i / 4 % p.width, py = Math.floor(i / 4 / p.width), [r, g, bl] = p.data.slice(i, i + 3), far = Math.max(...[0, 1, 2].map((k) => Math.abs(p.data[i + k] - q.data[i + k]))) > 3, side = py > p.height * 0.2 && py < p.height * 0.5 && (px < p.width * 0.1 || px > p.width * 0.9);
      if (r > 110 && g < 60 && bl < 60) { n++; x += px; y += py; } if (far) any++; if (side) { of++; if (far) back++; }
    }
    return { n, x: x / n - p.width / 2, y: y / n - p.height / 2, any: any / p.width / p.height, back: back / of };
  }, [now, was]);
  const pull = async (dx, dy, button = "left", key) => { await page.mouse.move(x0, y0); if (key) await page.keyboard.down(key); await page.mouse.down({ button }); await page.mouse.move(x0 + dx, y0 + dy, { steps: 6 }); await page.mouse.up({ button }); if (key) await page.keyboard.up(key); };
  const reset = async () => { await centre.click(); await centre.waitFor({ state: "hidden" }); await page.mouse.move(x0, y0); };

  const start = await look("start"), a = await read(start); check("the red box and the background are there", a.n > 200, a);
  check("a hint until the first drag", await status.textContent() === "Drag to turn, right-drag to move the camera"); check("nothing to reset yet", !await centre.isVisible());

  // ── left: the avatar ──
  await pull(70, 50); const left = await look("left"), l = await read(left, start);
  check("left drag to the right: the front of the avatar goes right", l.x > a.x + 15, { a, l }); check("the background stands still, and so does the camera's height", l.back === 0 && l.any > 0.01 && Math.abs(l.y - a.y) < 25, l);
  check("the hint is gone", await status.textContent() === "" && await f.evaluate(async () => (await chrome.storage.local.get("rxav.s-moved"))["rxav.s-moved"]) === true); await centre.waitFor();
  await reset(); const r = await read(await look(), start); check("Reset view turns it back", r.any < 0.001, r);
  await pull(-140, 0); const m = await read(await look(), start); check("to the left: its front goes left", m.x < a.x - 15 && m.back === 0, { a, m }); await reset();
  await canvas.focus(); for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight"); const k = await read(await look(), start); check("arrow right turns it like a drag to the right", k.x > a.x + 15 && k.back === 0, { a, k }); await centre.waitFor();
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowLeft"); const k2 = await read(await look(), start); check("arrow left turns it back and on", k2.x < a.x - 15 && k2.back === 0, { a, k2 }); await reset();

  // ── right: the camera ──
  await pull(70, 0, "right"); const right = await read(await look("right"), start); check("right drag to the right: the camera goes round, what is in front goes right, the background moves", right.x > a.x + 15 && right.back > 0.1, { a, right }); await reset();
  await pull(0, 60, "right"); const high = await read(await look(), start); check("right drag down: the camera goes up", high.y > a.y + 10 && high.back > 0.1, { a, high }); await reset();
  for (const [button, key] of [["left", "Shift"], ["right", "Shift"], ["left", "Control"], ["middle"]]) { await pull(60, 40, button, key); const s = await read(await look(), start); check(`${key ?? ""} ${button} slides: everything goes with the pointer`, s.x > a.x + 40 && s.y > a.y + 25 && s.back > 0.1, { a, s }); await reset(); }

  // ── all at once, and back ──
  await pull(500, 30); await pull(-260, 60, "right"); await pull(50, 20, "left", "Shift"); await page.mouse.wheel(0, 400); const far = await read(await look("all"), start); check("all moved", far.any > 0.2, far);
  await reset(); const home = await read(await look("reset"), start); check("Reset view brings back avatar, camera, slide and zoom", home.any < 0.001, home);

  // ── the turn stays with a new item, stays out of the profile picture, and comes back after it ──
  const panel = f.getByRole("button", { name: "Profile picture", exact: true }), away = f.getByRole("button", { name: "Back to your items" }), posed = async () => { await panel.click(); await f.getByRole("button", { name: "Use this picture" }).waitFor(); await page.mouse.move(x0, y0); await page.waitForTimeout(700); const p = await look(); await away.click(); return p; };
  const plain = await posed(); await pull(110, 0); const turned = await look(); const same = await read(await posed(), plain); check("the profile picture has no turn in it", same.any < 0.001, same);
  const back = await read(await look(), turned); check("and the turn is back after it", back.any < 0.001, back);
  await f.locator(".main").filter({ hasText: "Red Fedora" }).click(); await f.getByText("1 change not saved").waitFor(); await page.waitForTimeout(1500); const t = await read(turned), worn = await read(await look("worn"), turned);
  check("a new item, the same turn", Math.abs(worn.x - t.x) < 3 && worn.any > 0.001 && worn.back === 0, { t, worn });

  // ── a double click: it looks at the camera from its own turn ──
  await reset(); await pull(-200, 0); await page.mouse.move(x0, y0); await page.mouse.dblclick(x0, y0); await page.waitForTimeout(1500); const eyes = await read(await look("look")); check("turned away, it looks at the camera", Math.abs(eyes.x) < 25, eyes);
  check("no script errors", !b.errors.length, b.errors); await page.close();
}); } finally { await b.close(); }
