// The full editor from opening to Save. Prints the size and time of the first screen and of the first 3D picture.
//   node build.mjs --test && RX_OUT=dist-test node test/avatar-editor/editor.browser.mjs
// Breaks if: the 3D engine loads before the first screen, trying on sends something, a hat does not move in 3D, Save sends more than one request or more
// than what changed, a late outfit undoes Discard, a small window hides a part of the editor for good, or Roblox's chat bar covers Save or another button that sends something.
import fs from "node:fs";
import path from "node:path";
import { answer } from "../discover-chat/world.mjs";
import { ABOVE, chat, checks, frameOf, openEditorPage, ready, robloxShown, TWO_LINES, until } from "./mocks.mjs";

const SHOTS = process.env.SHOTS ?? path.resolve("test/shots"); fs.mkdirSync(SHOTS, { recursive: true });
const b = await openEditorPage({ outfits: [{ id: 2001, name: "Beach look" }] });
try { await checks("full editor", b, async (check) => {
  const { w } = b, page = await b.open(), f = await ready(page), patches = () => w.sent.filter((s) => s.path === "avatar/v4/avatar");
  const shown = () => f.evaluate(() => performance.getEntriesByName("rx-avatar-shown")[0]?.startTime ?? null);
  check("Roblox's editor is hidden, not removed", !await robloxShown(page) && await page.evaluate(() => !!document.querySelector("[data-mock=roblox]")));
  check("our page does not leave its address in Roblox's page", await page.evaluate(() => !document.documentElement.innerHTML.includes("chrome-extension://")));
  await until("the avatar is drawn in 3D", async () => await shown() !== null, 45_000);
  const before = [...b.scripts], kb = before.reduce((n, x) => n + x.kb, 0); // the browser's own timing list leaves out an extension's files
  console.log(`     first 3D picture after ${Math.round(await shown())} ms, ${Math.round(kb)} KB of script before it:`, before.filter((x) => x.kb > 20).map((x) => `${x.name} ${Math.round(x.kb)}`).join(", "));
  check("the engine is among the scripts before the avatar, and they stay small", before.some((x) => x.name.startsWith("engine-")) && kb > 500 && kb < 1430, String(kb));
  await page.screenshot({ path: path.join(SHOTS, "editor-dark.png") });

  // ── back in this tab again and again: asked once, ten seconds after the last time at the earliest, and the avatar that is there is not built anew ──
  await f.evaluate(() => { const real = Worker.prototype.postMessage; globalThis.makes = 0; Worker.prototype.postMessage = function (m, ...a) { if (m?.do === "make") globalThis.makes++; return real.call(this, m, ...a); }; });
  const reads = w.reads; for (let i = 0; i < 3; i++) { await f.evaluate(() => { dispatchEvent(new Event("blur")); dispatchEvent(new Event("focus")); }); await page.waitForTimeout(800); }
  await until("asked for what changed elsewhere", () => w.reads > reads, 15_000);
  check("back in this tab three times: one question to Roblox, and no new figure for the same avatar", w.reads === reads + 1 && await f.evaluate(() => globalThis.makes) === 0, { reads: w.reads - reads, makes: await f.evaluate(() => globalThis.makes) });

  const card = (name) => f.getByRole("button", { name: new RegExp(`^${name}`) }).and(f.locator(".main")), pressed = (name) => card(name).getAttribute("aria-pressed");

  // ── a big inventory scrolls, and only then asks for more ──
  const again = async () => { await f.getByRole("button", { name: "Recently worn" }).click(); await f.getByRole("button", { name: "All", exact: true }).click(); };
  w.many = 6; await again(); await f.getByText("Thing 3", { exact: true }).last().waitFor(); await page.waitForTimeout(700); // last: the list before it may still fade out
  const early = w.pages, spot = await f.getByText("Thing 3", { exact: true }).boundingBox();
  await page.mouse.move(spot.x + 20, spot.y - 40);
  await until("the last item is reached with the wheel", async () => { await page.mouse.wheel(0, 1500); return f.getByText("Thing 299", { exact: true }).isVisible(); });
  check("the list scrolls to its end, and its pages come while you scroll", early < 4 && w.pages === 6, `${early} pages at first, ${w.pages} at the end`);
  w.many = 0; await again(); await card("Red Fedora").waitFor();

  // ── try on, take off, undo ──
  await card("Red Fedora").click(); await until("worn", async () => await pressed("Red Fedora") === "true"); await until("a new hat is a new figure", () => f.evaluate(() => globalThis.makes > 0));
  await f.getByText("1 change not saved").waitFor();
  await card("Red Fedora").click(); await f.getByText("Everything is saved").waitFor();
  await card("Red Fedora").click(); await f.getByText("1 change not saved").waitFor();
  await f.getByRole("button", { name: "Undo (Ctrl+Z)" }).click(); await until("undone", async () => await pressed("Red Fedora") === "false");
  await f.getByRole("button", { name: "Redo (Ctrl+Y)" }).click(); await until("on again", async () => await pressed("Red Fedora") === "true");
  const fade = await f.getByRole("button", { name: "Undo (Ctrl+Z)" }).evaluate(async (e) => { // waits for the fade itself: a busy computer can need longer than the fade is
    e.setAttribute("aria-disabled", "true"); for (let n = 0; n < 100 && Number(getComputedStyle(e).opacity) >= 0.5; n++) await new Promise((r) => setTimeout(r, 50));
    const off = getComputedStyle(e).opacity; e.removeAttribute("aria-disabled"); return { off, on: getComputedStyle(e).opacity };
  });
  check("a button is not faded any more the moment it can be pressed: clicks on faded buttons do not count", Number(fade.off) < 0.5 && fade.on === "1", JSON.stringify(fade));
  check("trying on sends nothing", w.sent.length === 0, w.sent); check("and the three returns to the tab were never three questions", w.reads <= reads + 2, w.reads - reads); // two when the page was older than ten seconds at the first

  // ── move a hat ──
  await f.getByRole("button", { name: "Move, turn, resize" }).click();
  // while a panel slides in, the browser gives a click to the page around the frame now and then, and a window that is not half there yet takes no Enter; a person is not that fast
  const slidIn = () => page.waitForTimeout(400); await slidIn(); await f.getByRole("button", { name: "Cool Cap", exact: true }).click(); await f.getByRole("heading", { name: "Cool Cap", exact: true }).waitFor();
  const up = f.getByLabel("Up and down, exact"); await up.fill("9"); await up.press("Enter");
  check("past Roblox's limit: not taken", await f.getByText(/0\.25/).count() > 0);
  await up.fill("0.2"); await up.press("Enter"); await f.getByText("2 changes not saved").waitFor();
  await page.screenshot({ path: path.join(SHOTS, "editor-adjust.png") });
  await f.getByRole("button", { name: "Back to your items" }).click();

  // ── Save ──
  const save = f.getByRole("button", { name: "Save", exact: true }), under0 = await chat(page, false), at = await save.boundingBox(), over = await page.locator("#chat-container").boundingBox();
  check("the chat bar lies over the frame, not over Save", under0 > 0 && (at.x + at.width < over.x || at.y + at.height < over.y), { under0, at, over });
  await save.evaluate((e) => e.click()); await page.waitForTimeout(800);
  check("a script's click on Save does nothing", w.sent.length === 0);
  await save.click(); await f.getByText("Your avatar is saved", { exact: true }).waitFor();
  const [p] = patches(), hats = p.body.avatarDefinition.updateAvatarModel.assets;
  check("one request, only the items", patches().length === 1 && w.sent.length === 1 && p.body.updateTypes.join() === "UpdateAssets", w.sent);
  check("both hats, the moved one with its place", hats.length === 2 && hats.find((a) => a.id === 101).meta.position.Y === 0.2, hats);
  await f.getByText("Everything is saved").waitFor(); check("nothing left to save", await save.isDisabled());

  // ── a chat window opens after the editor: Save still works ──
  const under = await chat(page, true), had = patches().length; await f.locator(".main").filter({ hasText: "Red Fedora" }).click(); await f.getByText("1 change not saved").waitFor(); await page.waitForTimeout(6000); // the message of the last Save is gone
  await page.screenshot({ path: path.join(SHOTS, "editor-chat.png") }); await save.click(); await until("Save with a chat window open", () => patches().length > had);
  check("Save goes through with a chat window over the frame", under > 0 && patches().length === had + 1, { under, sent: patches().length - had }); await f.getByText("Everything is saved").waitFor(); await chat(page, false);

  // ── every list and tool opens ──
  for (const [tab, sub, text] of [["Body", "Skin color", /Whole body|All|Head/], ["Body", "Size", /Height/], ["Head", "Head options", /./], ["Animations", "Emotes", /./], ["Avatars", "On this device", /Keep this avatar/], ["Avatars", "Published", /./], ["Avatars", "View others", null]]) {
    await f.getByRole("tab", { name: tab }).click(); await f.getByRole("button", { name: sub, exact: true }).first().click();
    // "View others" starts with only its search field: no text, so any text there is left over from the list before
    await (text ? f.locator(".scroll").getByText(text).first() : f.locator(".scroll").getByRole("searchbox", { name: "User name or ID" })).waitFor(); check(`${tab} > ${sub} opens`, await f.getByText(/Couldn't load/).count() === 0);
  }
  for (const [button, title] of [["Layer order", "Layer order"], ["Profile picture", "Profile picture"], ["Settings", "Settings"], ["Tools", "Tools"], ["What it costs", /own|cost/i]]) {
    await f.getByRole("button", { name: button, exact: true }).first().click(); await f.getByRole("heading", { name: title }).first().waitFor(); await page.waitForTimeout(400);
    check(`${button} opens`, await f.getByText(/Couldn't load/).count() === 0); await f.getByRole("button", { name: "Back to your items" }).click();
  }
  for (const item of ["Screenshot", "Roblox's picture"]) { await f.getByRole("button", { name: "Pictures", exact: true }).click(); await f.getByRole("menuitem", { name: item }).click(); await f.getByRole("heading", { name: item }).waitFor(); check(`${item} opens`, true); await f.getByRole("button", { name: "Back to your items" }).click(); }

  // ── "are you sure?" inside the frame, with Roblox's chat bar over a corner of it: the browser calls all of the frame covered, so our script on the page says whether the window can be seen ──
  await f.getByRole("tab", { name: "Avatars" }).click(); await f.getByRole("button", { name: "On this device", exact: true }).click(); await f.getByRole("button", { name: /Keep this avatar/ }).waitFor(); await slidIn(); await f.getByRole("button", { name: /Keep this avatar/ }).click();
  await f.getByRole("dialog").getByRole("textbox").fill("Kept one"); await slidIn(); await f.getByRole("dialog").getByRole("textbox").press("Enter"); const kept = f.locator(".it").getByText("Kept one"); await kept.waitFor();
  const ask = async () => { await f.getByRole("button", { name: "More for Kept one" }).click(); await f.getByRole("menuitem", { name: "Replace with this avatar" }).click(); return f.getByRole("alertdialog").getByRole("button", { name: "Replace" }); };
  const lies = await chat(page, false); await page.evaluate(() => { const d = document.createElement("div"); d.id = "cover"; d.style.cssText = "position:fixed;inset:0;z-index:99999;background:#fff;opacity:.9;pointer-events:none"; document.body.append(d); });
  const yes = await ask(); await page.waitForTimeout(3000); check("something over the window that asks: its button stays asleep, and it says why", await yes.isDisabled() && await f.getByText(/covered this window/).isVisible());
  await page.evaluate(() => document.getElementById("cover").remove()); const gaps = yes.evaluate(() => new Promise((done) => { const all = [], from = performance.now(); let last = from; const tick = () => { const now = performance.now(); all.push(Math.round(now - last)); last = now; if (now - from < 4000) requestAnimationFrame(tick); else done(all.filter((n) => n > 100)); }; requestAnimationFrame(tick); })).then((all) => console.log("     frames over 100 ms after the cover left:", all.join()), () => {});
  if (process.env.CI) await gaps; await until("the button wakes up beside the chat bar", () => yes.isEnabled(), 5000); await yes.click();
  await f.getByText('"Kept one" is replaced').waitFor(); check("and with only the chat bar over the frame it works", lies > 0, lies);
  await f.getByRole("button", { name: "More for Kept one" }).click(); await f.getByRole("menuitem", { name: "Delete" }).click(); await answer(f.getByRole("alertdialog", { name: 'Delete "Kept one"?' }), "Delete"); await kept.waitFor({ state: "detached" }); await f.getByRole("button", { name: "Undo", exact: true }).click(); await kept.waitFor(); check("a kept avatar is deleted after a yes, and Undo brings it back", true);

  // ── an outfit that is slow to come: its card shows that, and Discard means it too ──
  await f.getByRole("tab", { name: "Everything" }).click(); await card("Red Fedora").click(); await f.getByText("1 change not saved").waitFor();
  await f.getByRole("tab", { name: "Avatars" }).click(); await f.getByRole("button", { name: "Creations", exact: true }).click(); await f.getByText("Beach look").first().waitFor(); await slidIn();
  let come; w.slow = new Promise((ok) => { come = ok; }); const beach = f.locator(".it").filter({ hasText: "Beach look" }), drop = f.getByRole("button", { name: "Discard", exact: true });
  await beach.locator(".main").click(); await until("the card waits, and its picture is dimmed", () => beach.locator(".pic").evaluate((e) => getComputedStyle(e).opacity === "0.5"));
  await drop.click(); await f.getByText("Everything is saved").waitFor(); come(); await page.waitForTimeout(1500); check("an outfit that comes after Discard stays off", await f.getByText("Everything is saved").isVisible());
  await beach.locator(".main").click(); await f.getByText(/changes? not saved/).waitFor(); check("and pressed again it comes on", true); await drop.click(); await f.getByText("Everything is saved").waitFor();

  // ── an outfit: asks for a name, one request ──
  await f.getByRole("button", { name: "Save as outfit" }).click(); const name = f.getByRole("dialog").getByRole("textbox"); await name.fill("My test"); await slidIn(); await name.press("Enter");
  await until("the outfit is made", () => w.outfits.some((o) => o.name === "My test")); check("the outfit is one request", w.sent.filter((x) => x.path === "avatar/v4/outfits/create").length === 1);

  // ── back to Roblox's editor ──
  await f.getByRole("button", { name: "Settings", exact: true }).click(); await f.getByRole("button", { name: "Use Roblox's editor" }).waitFor(); await slidIn();
  await Promise.all([page.waitForEvent("load"), f.getByRole("button", { name: "Use Roblox's editor" }).click()]);
  await page.locator("[data-rx=avapp-note]").waitFor(); check("after a Save the page loads again and shows Roblox's editor", await robloxShown(page) && !frameOf(page));
  await page.locator("[data-rx=avapp-reopen]").click(); await ready(page); check("and ours opens again from the note", !await robloxShown(page));

  // ── the categories are tabs: a press and the arrow keys keep the focus, and they stay on one line ──
  const k = frameOf(page), tab = (name) => k.getByRole("tab", { name }), on = (name) => tab(name).evaluate((e) => e.ariaSelected === "true" && e.getRootNode().activeElement === e);
  await tab("Clothing").click(); check("a pressed tab is chosen and has the focus", await on("Clothing") && await k.getByRole("button", { name: "Shirts", exact: true }).isVisible());
  await page.keyboard.press("ArrowRight"); check("arrow right: the next one", await on("Accessories") && await k.getByRole("button", { name: "Hats", exact: true }).isVisible()); await page.keyboard.press("Home"); check("Home: the first one", await on("Everything"));
  await page.evaluate(() => { document.getElementById("content").style.maxWidth = "none"; }); // as wide as on Roblox
  for (const [width, pictures] of [[1600, true], [1000, false], [800, false]]) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(300); await tab("Extras").click(); await page.waitForTimeout(300);
    const s = await k.locator(".tabs").evaluate((e) => { const a = [...e.querySelectorAll("[role=tab]")].map((t) => t.getBoundingClientRect()), b = e.getBoundingClientRect(); return { lines: new Set(a.map((r) => r.top)).size, pictures: [...e.querySelectorAll(".k-ic")].filter((i) => i.getClientRects().length).length, last: a.at(-1).right <= b.right + 1 }; });
    check(`${width} px: the categories on one line, ${pictures ? "with" : "without"} pictures, the chosen one in sight`, s.lines === 1 && s.pictures === (pictures ? 8 : 0) && s.last, s);
  }
  await tab("Everything").click();

  // ── narrow windows: room to search, and no picture reaches the next card ──
  const g = frameOf(page); await g.locator(".scroll .pic").nth(2).waitFor();
  for (const width of [800, 920, 1140]) {
    await page.setViewportSize({ width, height: 900 }); await page.waitForTimeout(300);
    const room = (await g.locator(".head .k-in").first().boundingBox()).width, close = await g.locator(".scroll .pic").evaluateAll((all) => { const r = all.map((e) => e.getBoundingClientRect()); return r.flatMap((a, i) => r.slice(i + 1).filter((b) => a.left < b.right + 11 && b.left < a.right + 11 && a.top < b.bottom && b.top < a.bottom)).length; });
    check(`a window of ${width} px: 175 px or more to search, 12 px between pictures`, room >= 175 && !close, { room, close });
  }
  check("no change went anywhere unknown", !b.leaks.some((l) => !l.startsWith("GET")), b.leaks); if (b.leaks.length) console.log("     lookups without a mock:", [...new Set(b.leaks)].join(", "));
  check("no script errors", !b.errors.length, b.errors);
  await page.close();
  b.w.light = true; const p2 = await b.open(); await ready(p2); await p2.waitForTimeout(3000); await p2.screenshot({ path: path.join(SHOTS, "editor-light.png") }); check("light theme", await frameOf(p2).evaluate(() => document.body.classList.contains("light-theme"))); await p2.close();

  // ── 26 things worn: two whole rows, how many more there are, and the plus, also in a small window ──
  const many = [[10, 8, "Hat"], [1, 11, "Shirt"], [1, 12, "Pants"], [1, 2, "TShirt"], [1, 18, "Face"], ...[27, 28, 29, 30, 31].map((t) => [1, t, "Part"]), ...[48, 50, 51, 52, 53, 54, 55].map((t) => [1, t, "Animation"])].flatMap(([n, id, name]) => Array.from({ length: n }, (_, i) => ({ id: 9000 + id * 10 + i, name: `${name} ${i + 1}`, assetType: { id, name }, currentVersionId: 1 })));
  b.w.light = false; b.w.many = 2; b.w.header = TWO_LINES; b.w.worn = { ...b.w.worn, assets: many }; const p3 = await b.open(), h = await ready(p3);
  const rows = () => h.locator(".wear").evaluate((el) => {
    const box = el.querySelector(".tray").getBoundingClientRect(), all = [...el.querySelector(".tray").children].map((x) => x.getBoundingClientRect()), inside = all.filter((r) => r.top > box.top - 1 && r.bottom < box.bottom + 1).length, [plus, more] = [...el.querySelector(".side").children].map((x) => x.getBoundingClientRect());
    return { worn: all.length, inside, cut: all.filter((r) => r.bottom > box.top + 1 && r.top < box.bottom - 1).length - inside, more: el.querySelector(".side").lastElementChild.textContent, seen: [plus, more].every((r) => r.height > 0 && r.bottom <= innerHeight) };
  });
  for (const [width, height] of [[1600, 900], [882, 593], [882, 540], [700, 560]]) {
    await p3.setViewportSize({ width, height }); await p3.waitForTimeout(600); const a = await rows(); await p3.screenshot({ path: path.join(SHOTS, `editor-worn-${width}x${height}.png`) });
    check(`26 things worn at ${width}x${height}: whole rows only, and the button counts the rest`, a.worn === 26 && a.cut === 0 && a.inside > 0 && a.more === `${26 - a.inside} more` && a.seen, a);
    const l = await h.locator(".app").evaluate((el, room) => {
      const at = (x) => x.getBoundingClientRect(), [stage, wear, bar] = [...el.querySelector(".left").children].map(at), all = [...el.querySelectorAll(".bar button")].map(at), tools = at(el.querySelector(".tools")), top = at(el.querySelector(".scroll")).top, cards = [...el.querySelectorAll(".scroll .it")].map(at), end = Math.min(room, at(el.querySelector(".scroll")).bottom);
      return { apart: stage.bottom <= wear.top && wear.bottom <= bar.top, tools: tools.bottom <= stage.bottom, buttons: all.length, lines: new Set(all.map((r) => Math.round((r.top + r.bottom) / 2))).size, seen: all.every((r) => r.left >= bar.left && r.right <= bar.right && r.bottom <= room), whole: cards.filter((r) => r.top >= top && r.bottom <= end).length, next: cards.some((r) => r.top < end - 20 && r.bottom > end), room: Math.round(end - top), widths: all.map((r) => Math.round(r.width)), bar: Math.round(bar.width) };
    }, height - ABOVE);
    check(`at ${width}x${height} nothing on the left overlaps, and Save, Discard, undo, redo and the cost are on one line on the screen`, l.apart && l.tools && l.buttons === 5 && l.lines === 1 && l.seen, l); check("and a whole row of items and a part of the next are seen", l.whole > 1 && l.next, l); console.log("    ", JSON.stringify(l));
    await h.locator(".wear .rest").click(); await p3.waitForTimeout(900); const z = await rows(); check("a press on it shows the next whole rows", z.cut === 0 && z.inside > 0 && z.more === `${26 - z.inside} more`, z);
  }
  // ── a low window: what sends something can be seen and pressed where it stands, beside Roblox's chat bar ──
  {
  b.w.many = 0; await p3.setViewportSize({ width: 882, height: 593 }); await p3.waitForTimeout(600); const bar = await p3.locator("#chat-container").boundingBox(), free = (r) => r.y >= ABOVE && r.y + r.height <= 593 - 12 /* where our frame ends */ && (r.y + r.height <= bar.y || r.x + r.width <= bar.x);
  const at = async (l) => { if (await p3.evaluate(() => { const was = scrollY; scrollTo(0, 0); return was; })) await p3.waitForTimeout(900); /* a button that just moved takes no press */ return l.first().boundingBox(); }, tap = async (l) => { const r = await at(l); await p3.mouse.click(r.x + r.width / 2, r.y + r.height / 2); return r; }, tab = (name) => h.getByRole("tab", { name }), named = (name, l = h) => l.getByRole("button", { name, exact: true }).first(), low = (name) => p3.screenshot({ path: path.join(SHOTS, `editor-low-${name}.png`) });
  await tap(named("Profile picture")); const use = named("Use this picture"); await use.waitFor(); await h.getByRole("radio", { name: "Your own camera" }).or(named("Your own camera")).first().click(); await h.getByRole("slider", { name: /^Turn/ }).focus(); for (let i = 0; i < 9; i++) await p3.keyboard.press("ArrowRight"); await p3.waitForTimeout(900);
  let had = b.w.sent.length; const useAt = await tap(use), said = h.locator(".keep p[role=status]"); await until("the picture is sent", () => b.w.sent.length > had); await until("the answer is there", async () => /\S/.test(await said.textContent()) && !/…$/.test(await said.textContent())); const saidAt = await at(said); await low("picture");
  check("a low window: 'Use this picture' stands on the screen, with its answer right above it", free(useAt) && free(saidAt) && useAt.y - saidAt.y < 60, { useAt, saidAt, said: await said.textContent() }); await named("Back to your items").click();
  await tab("Avatars").click(); await named("Creations").click(); await h.getByRole("button", { name: "More for Beach look" }).click(); await h.getByRole("menuitem", { name: "Replace with this avatar" }).click();
  const asks = h.getByRole("alertdialog"), sure = named("Replace", asks); await asks.waitFor(); await until("the question can be answered", () => sure.isEnabled()); await p3.waitForTimeout(600); const askAt = await at(asks.locator(".k-wn")); await low("question"); had = b.w.sent.length; await p3.waitForTimeout(700); await tap(sure);
  await until("the outfit is replaced", () => b.w.sent.length > had); check("a low window: a question with a long list is all on the screen, and its button can be pressed", askAt.y >= ABOVE && askAt.y + askAt.height <= bar.y, askAt); await asks.waitFor({ state: "detached" }); await named("Close message").click(); // "… is replaced" lies on the first emote for 5 s, and would take the press
  await tab("Animations").click(); await named("Emotes").click(); const emote = (i) => h.locator(".items .main").nth(i); await emote(1).waitFor(); await p3.waitForTimeout(900); had = b.w.sent.length; const firstAt = await tap(emote(0)); await tap(emote(1));
  await until("both emotes are sent", () => b.w.sent.length > had + 1); await h.getByText(/ is in slot 2$/).waitFor(); await low("emotes");
  check("a low window: the emotes begin on the screen, and two quick presses fill two slots", firstAt.y + firstAt.height / 2 < bar.y && b.w.emotes.map((x) => x.position).join() === "1,2" && new Set(b.w.emotes.map((x) => x.assetId)).size === 2, { firstAt, emotes: b.w.emotes });
  await tab("Everything").click();
  }

  // ── one above the other ──
  await p3.setViewportSize({ width: 660, height: 560 }); await p3.waitForTimeout(600); await p3.screenshot({ path: path.join(SHOTS, "editor-stacked.png") });
  const stacked = () => h.locator(".app").evaluate((el) => {
    const at = (x) => x.getBoundingClientRect(), all = [...el.querySelector(".left").children, el.querySelector(".right")].map(at);
    return { apart: all.every((r, i) => !i || all[i - 1].bottom <= r.top), inside: all.every((r) => r.left >= 0 && r.right <= innerWidth), tools: at(el.querySelector(".tools")).bottom <= all[0].bottom, lists: Math.round(all[3].height), seen: at(el.querySelector(".savebox")).top >= 0 && all[3].bottom <= innerHeight + 1 };
  });
  const s = await stacked(); check("660x560: nothing overlaps or is wider than the window, and there are 320 px for the lists", s.apart && s.inside && s.tools && s.lists >= 320, s);
  await h.getByRole("button", { name: "Settings", exact: true }).click(); await until("a tool that opens further down is brought to the screen, with Save", async () => (await stacked()).seen, 5000); await p3.screenshot({ path: path.join(SHOTS, "editor-stacked-tool.png") });
  await p3.close();
}); } finally { await b.close(); }
