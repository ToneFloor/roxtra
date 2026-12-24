// Game page and Roblox answers for the browser checks of this area. Nothing here is real data.
export const PLACE = 5, UNIVERSE = 50, ME = 777;
export const srv = (id, playing, { fps = 60, ping = 60, max = 35, tokens = [], players = [] } = {}) => ({ id, maxPlayers: max, playing, fps, ping, playerTokens: tokens, players });
const face = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#6a7"/></svg>');

export const gamePage = ({ signedIn = true, play = '<button type="button" class="btn-common-play-game-lg game-play-button-lg" id="rbx-play">Play</button>' } = {}) => `<!doctype html><html><head><title>mock</title>${signedIn ? `<meta name="user-data" data-userid="${ME}" data-name="me">` : ""}
<style>body{margin:0;font:16px sans-serif;background:#121215;color:#fff}#c{width:970px;margin:40px auto}#game-details-play-button-container{display:flex;width:360px;height:56px}#rbx-play{border:0;border-radius:8px;background:#335fff;color:#fff;font-size:20px;flex:1}.rx-qb{background:#335fff;color:#fff}.tab-pane{display:none}.tab-pane.active{display:block}</style></head>
<body class="rbx-body dark-theme"><div id="c"><div id="game-detail-meta-data" data-universe-id="${UNIVERSE}" data-place-id="${PLACE}"></div><div class="game-title-container"><h1 class="game-name">Tower Climb</h1></div>
<div id="game-details-play-button-container">${play}</div><p><a href="#game-instances" id="tab" onclick="document.getElementById('game-instances').classList.add('active')">Servers</a></p>
<div id="game-instances" class="tab-pane"><div id="rbx-public-running-games">Roblox's own list</div></div></div></body></html>`;

/** Mocked Roblox. `calls` lists every request as "METHOD path?query". */
export function roblox(over = {}) {
  const calls = [], hit = (q) => { const u = new URL(q.url()); calls.push(`${q.method()} ${u.pathname}${u.search}`); return u; };
  const asc = Array.from({ length: 30 }, (_, i) => srv(`a${String(i).padStart(2, "0")}`, i + 1, { ping: 40 + ((i * 17) % 120), tokens: [`t${i}a`, `t${i}b`].slice(0, i + 1) }));
  asc[1] = srv("a01", 2, { fps: 25, ping: 120 }); asc[3] = srv("a03", 4, { ping: 300 });
  const second = Array.from({ length: 4 }, (_, i) => srv(`b0${i}`, 31 + i, { ping: 80 })), open = [srv("o00", 34, { fps: 15, ping: 380 }), srv("o01", 34, { ping: 50 }), srv("o02", 33)];
  const state = { limit: 0, down: false }; // limit: the seconds Roblox makes us wait
  const routes = {
    "https://games.roblox.com/v1/games/*/servers/Public*": (q) => {
      const u = hit(q);
      if (state.down) return { status: 500 };
      if (state.limit) return { status: 429, headers: { "retry-after": String(state.limit), "access-control-expose-headers": "retry-after" } };
      if (u.searchParams.get("excludeFullGames") === "true") return { json: { nextPageCursor: null, data: open } };
      if (u.searchParams.get("sortOrder") === "Desc") return { json: { nextPageCursor: null, data: Array.from({ length: 5 }, (_, i) => srv(`d0${i}`, 35)) } };
      return { json: u.searchParams.get("cursor") ? { nextPageCursor: null, data: second } : { nextPageCursor: "p2", data: asc } };
    },
    "https://games.roblox.com/v1/games/*/servers/Friend*": (q) => { hit(q); return { json: { data: [srv("a05", 6, { players: [{ id: 11, name: "ann", displayName: "Ann" }, { id: 12, name: "ben" }] }), srv("f-away", 3, { max: 12, players: [{ id: 13, name: "cat" }] })] } }; },
    "https://thumbnails.roblox.com/v1/batch*": (q) => { hit(q); return { json: { data: JSON.parse(q.postData()).map((x) => ({ requestId: x.requestId, targetId: x.targetId ?? 0, state: "Completed", imageUrl: face })) } }; },
    "https://presence.roblox.com/v1/presence/users": { userPresences: [{ userId: ME, userPresenceType: 1 }] }, // the launch notice looks where you are
    "https://users.roblox.com/v1/users/authenticated": () => ({ json: { id: ME, name: "me", displayName: "Me" } }),
    "https://auth.roblox.com/v1/client-assertion/": { clientAssertion: "a" },
    "https://auth.roblox.com/v1/authentication-ticket": (q) => { hit(q); return { headers: { "rbx-authentication-ticket": "MOCKTICKET0123456789-launch", "access-control-expose-headers": "rbx-authentication-ticket,x-csrf-token" } }; },
    ...over,
  };
  return { calls, routes, state, count: (part) => calls.filter((c) => c.includes(part)).length };
}
/** A card's height, and the one it has while it is not drawn. The first row: no friends' line in it. In a font that makes its number line 21 px high when nothing holds it, as on the real site. */
export const cardHeights = async (page) => { const c = page.locator('#rx-list [data-id="a00"]'); await c.scrollIntoViewIfNeeded(); return c.evaluate((e) => {
  const was = e.style.cssText; document.body.style.setProperty("--rx-font", "Segoe UI"); e.style.alignSelf = "start"; const drawn = e.offsetHeight;
  e.style.containIntrinsicSize = e.style.containIntrinsicSize.replace("auto ", ""); e.style.contentVisibility = "hidden"; const kept = e.offsetHeight; // "auto" would be the height it had
  e.style.cssText = was; document.body.style.removeProperty("--rx-font"); return [drawn, kept];
}); };
/** Links to the Roblox app, caught instead of opened. Call it before the page opens. */
export async function catchLaunches(ctx) {
  const list = [];
  await ctx.exposeBinding("__launched", (_, u) => { list.push(u); });
  await ctx.addInitScript(() => document.addEventListener("click", (e) => { const h = e.target?.closest?.("a")?.getAttribute("href") ?? ""; if (/^roblox(-player)?:/.test(h)) { e.preventDefault(); window.__launched(h); } }, true));
  return list;
}
/** "server a05", "public 5", ... from a roblox-player: link. */
export function target(uri = "") {
  const at = /placelauncherurl:([^+]+)/.exec(uri), q = at && new URL(decodeURIComponent(at[1])).searchParams;
  if (!q) return uri;
  return { RequestGameJob: () => `server ${q.get("gameId")}`, RequestGame: () => `public ${q.get("placeId")}`, RequestPrivateGame: () => `private ${q.get("accessCode") ?? q.get("linkCode")}`, RequestFollowUser: () => `follow ${q.get("userId")}` }[q.get("request")]?.() ?? uri;
}
/** Requests nothing answered that this area could have sent. Other areas ask for their own things on the same page. */
export const ours = (b) => b.leaks.filter((l) => /servers|gamejoin|authentication-ticket|presence|friends\/statuses|badges|\/sorts/.test(l));
/** A console line that is not about this area: an answer this mock left out, or another area's own message. */
export const foreign = (e) => /Failed to load resource/.test(e) || /^\[ROXTRA\] (?!servers)/.test(e);
export function checker() {
  let bad = 0;
  const check = (name, ok, more = "") => { if (!ok) bad++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !more ? "" : `  (${typeof more === "string" ? more : JSON.stringify(more)})`}`); };
  return { check, end: () => { process.exitCode = bad ? 1 : 0; console.log(bad ? `${bad} FAILED` : "all passed"); } };
}
/** The newest answer of `read`, as soon as `ok` likes it, else the one after `ms`: a busy computer gets time, a wrong answer still fails. */
export async function soon(read, ok, ms = 5000) {
  for (const stop = Date.now() + ms; ; await new Promise((r) => setTimeout(r, 40))) { const got = await read(); if (ok(got) || Date.now() > stop) return got; }
}
/** Click once it has faded in: the kit takes no press on something you can hardly see yet, and a script is faster than any hand. */
export async function press(loc) {
  await loc.waitFor();
  await soon(() => loc.evaluate((el) => { let o = 1; for (let e = el; e; e = e.assignedSlot ?? e.parentElement ?? e.getRootNode().host) o *= Number(getComputedStyle(e).opacity); return o; }), (o) => o > 0.99);
  await loc.click();
}
/** Runs one part of a script. When it stops, that is one FAIL line, `tidy` puts the page back, and the next part still runs. */
export const steps = (results, tidy = async () => {}) => async (name, run) => {
  try { await run(); return true; } catch (e) {
    results.push(false); console.log(`FAIL  ${name}: it stopped here: ${String(e?.message ?? e).replace(/\u001b\[\d+m/g, "").split("\n").filter((l) => l.trim()).slice(0, 4).join(" | ")}`);
    await tidy().catch(() => {});
    return false;
  }
};
/** A press beside everything: the kit closes its menus on it, and the page notices nothing. */
export const pressBeside = (p) => p.evaluate(() => { document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true, clientX: 1, clientY: 1 })); });
/** Escape closes `sel`. Gives false when it did not: then it prints why and closes it another way, so the script can go on. */
export async function escape(p, sel) {
  await p.evaluate(() => { window.__key = false; addEventListener("keydown", () => { window.__key = true; }, { capture: true, once: true }); });
  await p.keyboard.press("Escape");
  if (await soon(() => p.locator(sel).count(), (n) => n === 0, 3000) === 0) return true;
  console.log(`    Escape left ${sel}:`, JSON.stringify(await p.locator(sel).first().evaluate(async (el) => {
    const box = el.closest(".k-fl") ?? el, frame = await Promise.race([new Promise((r) => requestAnimationFrame(() => r(true))), new Promise((r) => setTimeout(() => r(false), 500))]), f = document.activeElement;
    // key true: the page got it, so the kit did not take it. leaving true: the kit closed it, but its fade never ended
    return { key: window.__key, leaving: box.inert, opacity: getComputedStyle(box).opacity, moves: box.getAnimations().map((a) => [a.playState, Math.round(Number(a.currentTime))]), frame, hidden: document.hidden, focused: document.hasFocus(), on: f && `${f.localName}#${f.id}` };
  }).catch((e) => String(e))));
  await pressBeside(p); await p.locator(sel).first().waitFor({ state: "detached", timeout: 3000 }).catch(() => {});
  return false;
}
