// Banned friends on Home and the Friends page: real name, @username, a Banned chip and a rebuilt picture.
//   node build.mjs --test && RX_OUT=dist-test node test/profile/reveal.browser.mjs
// Breaks if: somebody without banned friends pays for the feature, a living friend is called banned, pictures are built side by side, a name is read as
// HTML, a reused tile keeps the last person's name, a card whose name comes late stays "Account Deleted", or switching it off leaves something behind.
import { ME, PIXEL, profileRoutes, run, until } from "./mocks.mjs";

const GREY = "https://tr.rbxcdn.com/180DAY-87249609dae614261c1058785f217b72/150/150/UnapprovedImage/Webp/noFilter";
const NAMES = { 6: ["qa", "QA <b>Dn</b>"], 17: ["test", "Test Dn"], 101: ["zed", "Zed Z"], 18: ["", ""] }; // 18: the names service answers without a name (decision 36)
const tile = (id, name, src) => `<div class="friends-carousel-tile" data-t="${id}" style="width:92px"><div class="avatar avatar-card-fullbody"><a class="avatar-card-link" href="https://www.roblox.com/users/${id}/profile"><span class="avatar-card-image"><img src="${src}" width="90" height="90" alt=""></span></a></div>
  <a data-testid="friends-carousel-tile-labels" href="https://www.roblox.com/users/${id}/profile"><div class="text-title-small"><span class="text-truncate-end">${name}</span></div></a></div>`;
const page = (tiles) => `<!doctype html><html><head><meta charset="utf-8"><title>Friends</title><meta name="user-data" data-userid="${ME}" data-name="me"></head><body class="rbx-body dark-theme"><div id="HomeContainer"><div class="friends-carousel-container" style="display:flex;gap:12px">${tiles}</div></div><div id="content"></div></body></html>`;
const LIVING = tile(101, "Zed Z", PIXEL), GONE = [6, 17, 18].map((id) => tile(id, "Account Deleted", GREY)).join("");

await run("banned friends", {}, async (b, check) => {
  let busy = 0, most = 0;
  const renders = [], asked = [];
  const routes = profileRoutes([], {
    "https://users.roblox.com/v1/users": (q) => { const ids = JSON.parse(q.postData()).userIds; asked.push(...ids); return { json: { data: ids.filter((id) => NAMES[id]).map((id) => ({ id, name: NAMES[id][0], displayName: NAMES[id][1] })) } }; },
    "https://avatar.roblox.com/v2/avatar/users/*/avatar": { playerAvatarType: "R15", scales: { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 }, bodyColor3s: Object.fromEntries(["head", "torso", "rightArm", "leftArm", "rightLeg", "leftLeg"].map((p) => [`${p}Color3`, "F8D95C"])), assets: [], emotes: [] },
    "https://avatar.roblox.com/v1/avatar/render": async () => { renders.push(1); most = Math.max(most, ++busy); await new Promise((r) => setTimeout(r, 300)); busy--; return { json: { state: "Completed", imageUrl: `https://tr.rbxcdn.com/render-${renders.length}.webp` } }; },
    "https://tr.rbxcdn.com/render-*": () => ({ headers: { "content-type": "image/svg+xml" }, body: '<svg xmlns="http://www.w3.org/2000/svg" width="150" height="150"/>' }), // a file that can't be drawn is not shown
  });

  const calm = await b.page("/home", page(LIVING), routes);
  await calm.waitForTimeout(1500);
  check("nobody banned: no picture is built, nothing is drawn", renders.length === 0 && await calm.locator("[class*=rx-rv]").count() === 0);
  await calm.close();

  const home = await b.page("/home", page(LIVING + GONE), routes);
  await until(home, "both chips", async () => await home.locator(".rx-rv-chip").count() === 2);
  check("the real name, as text", (await home.locator('[data-t="6"] .rx-rv-name').innerText()) === "QA <b>Dn</b>" && (await home.locator('[data-t="6"] .rx-rv-user').innerText()) === "@qa");
  check("no name from Roblox: its own words stay, no chip, and nothing is hidden", await home.locator('[data-t="18"]').getByText("Account Deleted").isVisible() && await home.locator('[data-t="18"] [class*=rx-rv]').count() === 0);
  check("the living friend is left alone", await home.locator('[data-t="101"] [class*=rx-rv]').count() === 0);
  await until(home, "both pictures", async () => await home.locator("img.rx-rv-img").count() === 2);
  check("pictures are built one at a time, once each", most === 1 && renders.length === 2, { most, renders: renders.length });

  // Roblox uses the tile again for somebody else
  await home.evaluate((src) => { const t = document.querySelector('[data-t="17"]'); for (const a of t.querySelectorAll("a[href]")) a.setAttribute("href", "https://www.roblox.com/users/101/profile"); t.querySelector("img:not([class*=rx-rv])").setAttribute("src", src); t.querySelector(".text-truncate-end:not([class*=rx-rv])").textContent = "Zed Z"; }, PIXEL);
  await until(home, "a reused tile drops the banned name", async () => await home.locator('[data-t="17"] [class*=rx-rv]').count() === 0);
  check("a reused tile shows its new person", await home.locator('[data-t="17"]').getByText("Zed Z").isVisible());

  await b.set({ "friends.revealBanned": false });
  await until(home, "switched off: all of it goes", async () => await home.locator("[class*=rx-rv]").count() === 0);
  check("Roblox's own words are back", await home.locator('[data-t="6"]').getByText("Account Deleted").isVisible());
  await home.close();

  const before = renders.length;
  await b.set({ "friends.revealBanned": true });
  const friends = await b.page("/users/friends", page(LIVING + GONE), routes);
  await until(friends, "the Friends page too", async () => await friends.locator("img.rx-rv-img").count() === 2);
  check("the pictures kept from Home are used", renders.length === before, { before, now: renders.length });
  await friends.close();

  // Friends, Requests: Roblox puts the card there first and writes the name later. Alone nothing of ours is loaded yet, beside others it is
  for (const [others, name] of [["", ""], [GONE, "…"]]) {
    const late = await b.page("/users/friends", page(tile(17, name, PIXEL).replace('data-t="17"', 'data-t="late"') + others), routes);
    await late.waitForTimeout(1500);
    check("a card without a name is left alone", await late.locator('[data-t="late"] [class*=rx-rv]').count() === 0);
    await late.evaluate(() => { const e = document.querySelector('[data-t="late"] .text-truncate-end'); if (e.firstChild) e.firstChild.data = "Account Deleted"; else e.textContent = "Account Deleted"; });
    await until(late, `the name came later, ${others ? "beside others" : "alone"}`, async () => await late.locator('[data-t="late"] .rx-rv-chip').count() === 1);
    await late.close();
  }
});
