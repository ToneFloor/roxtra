// What fakes can't prove: the kit in a real browser, with real clicks and keys.
// The parts don't depend on each other: each has its own page and they run side by side. Speed is measured last, alone.
//   node test/ui/kit-check.mjs [part ...]
import { browser, serve } from "./demo.mjs";
import { parts as split } from "./size.mjs";

const s = await serve(), b = await browser(), bad = [];
let n = 0;
const check = (name, ok, got = "") => { n++; if (!ok) bad.push(name); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  got: ${JSON.stringify(got)}`}`); };
async function open(query) {
  const c = await b.newContext({ viewport: { width: 1000, height: 800 } }), p = await c.newPage(); // its own context: focus in one part never disturbs another
  p.setDefaultTimeout(5000);
  p.on("console", (m) => { if (["error", "warning"].includes(m.type())) bad.push(`console (${query}): ${m.text()}`); });
  p.on("pageerror", (e) => bad.push(`error (${query}): ${e.stack}`));
  await p.goto(`${s.url}?${query}`); await p.waitForSelector("html[data-ready]", { state: "attached" });
  return p;
}
/** Playwright can't see into closed roots; the browser's own debugger can. */
async function deep(p, css) {
  const c = await p.context().newCDPSession(p), { root } = await c.send("DOM.getDocument", { depth: -1, pierce: true }), roots = [];
  (function walk(x) { for (const r of x.shadowRoots ?? []) roots.push(r); for (const k of [...(x.children ?? []), ...(x.shadowRoots ?? [])]) walk(k); })(root);
  for (const r of roots) { const { nodeId } = await c.send("DOM.querySelector", { nodeId: r.nodeId, selector: css }); if (!nodeId) continue; const { model } = await c.send("DOM.getBoxModel", { nodeId }).catch(() => ({})); if (model) { const q = model.border; return { x: (q[0] + q[4]) / 2, y: (q[1] + q[5]) / 2, type: r.shadowRootType }; } }
  return null;
}
/** Where the confirm button is once it is awake, or null after two seconds. */
async function awake(p) { for (let i = 0; i < 50; i++) { const at = await deep(p, "footer button:last-child:not(:disabled)"); if (at) { await p.waitForTimeout(130); const still = await deep(p, "footer button:last-child:not(:disabled)"); if (still) return still; } await p.waitForTimeout(40); } return null; }
const stage = (p) => p.evaluate(() => { const host = document.createElement("div"); host.id = "h"; document.body.append(host); window.root = kit.mount(host); window.log = []; });
const listeners = async (p) => { const c = await p.context().newCDPSession(p); let sum = 0; for (const o of ["window", "document", "navigation"]) { const { result } = await c.send("Runtime.evaluate", { expression: o }); sum += (await c.send("DOMDebugger.getEventListeners", { objectId: result.objectId })).listeners.length; } return sum; };

const deepFocus = (p) => p.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a?.textContent ?? ""; });

const parts = {
 async motion(p) {
  let r;
  // ── nobody pressed anything: a page that fills itself fades in with CSS, without measuring. After a press the kit moves things ──
  const fills = (pressed) => p.evaluate(async (isActive) => { // Playwright's evaluate counts as a press, so say it ourselves
    Object.defineProperty(navigator, "userActivation", { value: { isActive }, configurable: true });
    const box = kit.h("div", null, kit.skeleton("text")), fold = kit.h("div", { hidden: true }, "list"), after = kit.h("div", null, "below"); root.box.append(box, fold, after);
    const real = Element.prototype.getBoundingClientRect; let asked = 0; Element.prototype.getBoundingClientRect = function () { asked++; return real.call(this); };
    kit.swap(box, kit.h("p", null, "loaded")); kit.collapse(fold, true);
    Element.prototype.getBoundingClientRect = real;
    const css = (el) => el.getAnimations().filter((a) => a.animationName === "rx-fade").length, got = { asked, fades: [css(box.lastElementChild), css(fold)], panes: box.childElementCount, open: !fold.hidden };
    const marked = () => [box.lastElementChild, fold].some((el) => el.classList.contains("k-new"));
    for (let i = 0; i < 30 && (i < 4 || marked()); i++) await new Promise((ok) => setTimeout(ok, 100)); // a busy computer needs longer
    got.left = marked(); got.panesAfter = box.childElementCount;
    box.remove(); fold.remove(); after.remove(); delete navigator.userActivation; return got;
  }, pressed);
  r = await fills(false); check("content that appears by itself: fades in with CSS, nothing measured, no trace after", JSON.stringify(r) === '{"asked":0,"fades":[1,1],"panes":1,"open":true,"left":false,"panesAfter":1}', r);
  r = await fills(true); check("the same after a press: both contents cross and what is below glides", r.asked > 0 && r.fades.join() === "0,0" && r.panes === 2 && r.panesAfter === 1, r);
  // ── interruption ───────────────────────────────────────────────────────────
  r = await p.evaluate(async () => {
    const el = kit.h("div", { style: "width:100px;height:50px" }, "x"); root.box.append(el);
    const first = kit.enter(el, { from: "down" });
    const a = el.getAnimations()[0]; a.pause(); a.currentTime = 40;
    const at = { o: +getComputedStyle(el).opacity, y: getComputedStyle(el).translate };
    const out = kit.exit(el);
    const b2 = el.getAnimations(); b2[0].pause(); b2[0].currentTime = 0;
    const from = { o: +getComputedStyle(el).opacity, y: getComputedStyle(el).translate }, ms = b2[0].effect.getTiming().duration;
    const n = b2.length, ended = await first;
    const back = kit.enter(el); const c = el.getAnimations(); const gone = await out;
    await back;
    return { at, from, n, ms, ended, gone, still: el.isConnected, inert: el.inert, left: el.getAnimations().length, running: inner.running(), c: c.length };
  });
  check("a second press starts from where the element is", Math.abs(r.at.o - r.from.o) < 0.01 && r.at.y === r.from.y && r.at.o > 0.05 && r.at.o < 0.98, r);
  check("only one animation at a time, and a shorter way takes less time", r.n === 1 && r.c === 1 && r.ms < 120, r);
  check("taken over: the old promise says false and nothing is removed", r.ended === false && r.gone === false && r.still && !r.inert, r);
  check("nothing is left running afterwards", r.left === 0 && r.running === 0, r);

  r = await p.evaluate(async () => {
    root.box.replaceChildren();
    const box = kit.h("div", null, kit.h("div", { style: "height:200px" }, "text")), after = kit.h("p", null, "after"); box.hidden = true;
    root.box.append(box, after);
    const y0 = after.getBoundingClientRect().top;
    const opening = kit.collapse(box, true);
    const all = [box, box.firstElementChild, after].map((e) => e.getAnimations()[0]); all.forEach((a) => { a.pause(); a.currentTime = 90; });
    const y1 = after.getBoundingClientRect().top, inner1 = box.firstElementChild.getBoundingClientRect().top, boxTop = box.offsetTop;
    const closing = kit.collapse(box, false);
    const all2 = [box, box.firstElementChild, after].map((e) => e.getAnimations()[0]); all2.forEach((a) => { a.pause(); a.currentTime = 0; });
    const y2 = after.getBoundingClientRect().top; all2.forEach((a) => a.play());
    const o = await opening, c = await closing;
    return { y0, y1, y2, inner1, boxTop, o, c, end: after.getBoundingClientRect().top, hidden: box.hidden, left: after.getAnimations().length, h: root.box.getBoundingClientRect().top };
  });
  check("height open: what is below glides, the content itself stands still", r.y1 > r.y0 + 10 && r.y1 < r.y0 + 199 && Math.abs(r.inner1 - r.y0) < 1, r);
  check("height close halfway: turns round without a jump and ends shut", Math.abs(r.y1 - r.y2) < 0.6 && r.o === false && r.c === true && r.hidden && Math.abs(r.end - r.y0) < 0.6 && r.left === 0, r);

  r = await p.evaluate(async () => {
    root.box.replaceChildren();
    const list = kit.h("div", null, ...[1, 2, 3, 4].map((i) => kit.h("div", { style: "height:40px", id: `i${i}` }, i))); root.box.append(list);
    const [a, b3, c, d] = list.children, tops = () => [a, b3, c, d].map((e) => Math.round(e.getBoundingClientRect().top));
    const t0 = tops();
    kit.reorder(list, () => { list.prepend(d); b3.remove(); });
    const first = tops();
    for (const e of [a, c, d]) for (const x of e.getAnimations()) { x.pause(); x.currentTime = 100; }
    const mid = tops();
    const done = kit.reorder(list, () => list.append(d));
    for (const e of [a, c, d]) for (const x of e.getAnimations()) { x.pause(); x.currentTime = 0; }
    const mid2 = tops(); for (const e of [a, c, d]) for (const x of e.getAnimations()) x.play();
    await done; await new Promise((ok) => setTimeout(ok, 300));
    return { t0, first, mid, mid2, kids: list.children.length, styles: [a, c, d].map((e) => e.style.cssText) };
  });
  check("reorder: every item starts at its old place", r.t0.every((t, i) => Math.abs(t - r.first[i]) <= 1), r);
  check("reorder again halfway: no jump", [0, 2, 3].every((i) => Math.abs(r.mid[i] - r.mid2[i]) <= 1), r);
  check("a removed item is really gone and no style stays behind", r.kids === 3 && r.styles.every((c) => c === "height: 40px;"), r);

 },
 async clicks(p) {
  // ── clicks ─────────────────────────────────────────────────────────────────
  await p.evaluate(() => { root.box.replaceChildren(); window.log = []; window.btn = kit.button({ label: "Pay", onPress: () => log.push("press") }); root.box.append(btn.el); });
  const at = await p.evaluate(() => { const q = btn.el.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
  const press = () => p.mouse.click(at.x, at.y), count = () => p.evaluate(() => log.length);
  await p.evaluate(() => { btn.el.click(); btn.el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  check("a page script's click does nothing", (await count()) === 0);
  await p.evaluate(() => { kit.enter(root.box); window.an = root.box.getAnimations()[0]; an.pause(); an.currentTime = 2; });
  await press();
  check("not clickable while it is still faint", (await count()) === 0);
  await p.evaluate(() => { an.currentTime = 70; });
  const o = await p.evaluate(() => +getComputedStyle(root.box).opacity);
  await press();
  check("clickable as soon as it is visible, before the motion ends", (await count()) === 1 && o < 1, { o, n: await count() });
  await p.evaluate(() => { an.finish(); document.getElementById("h").style.opacity = "0.05"; });
  await press(); check("a page that hides the host gets no click", (await count()) === 1);
  await p.evaluate(() => { document.getElementById("h").style.opacity = ""; const c = document.createElement("div"); c.id = "cover"; c.style.cssText = "position:fixed;inset:0;z-index:99999"; document.body.append(c); btn.el.focus(); });
  await p.keyboard.press("Enter"); check("Enter on a covered button does nothing", (await count()) === 1);
  await p.evaluate(() => { document.getElementById("cover").remove(); btn.el.focus(); });
  await p.evaluate(() => { const far = document.createElement("div"); far.id = "far"; far.style.cssText = "position:fixed;right:0;bottom:0;width:90px;height:90px;background:#ddd"; far.addEventListener("pointerdown", (e) => btn.el.setPointerCapture(e.pointerId)); document.body.append(far); window.n0 = log.length; });
  await p.mouse.click(960, 760); check("a click made elsewhere and sent to our button does nothing", await p.evaluate(() => { far.remove(); const same = log.length === n0; log.length = 1; return same; })); await p.evaluate(() => btn.el.focus());
  await p.evaluate(() => { const x = document.getElementById("h"); x.style.cssText = "filter:opacity(1);height:12px;overflow:hidden"; }); await p.mouse.click(at.x, at.y - 16); check("a harmless filter and a mostly hidden button do not block a real press", (await count()) === 2, await count()); await p.evaluate(() => { document.getElementById("h").style.cssText = ""; log.length = 1; btn.el.focus(); });
  await p.keyboard.press("Enter"); check("Enter on a visible button works", (await count()) === 2, await count());
  const slow = await p.evaluate(() => { log = []; const b = kit.button({ label: "Open", onPress: () => { log.push("open"); return new Promise((ok) => { window.loaded = ok; }); } }); root.box.replaceChildren(b.el); const q = b.el.getBoundingClientRect(); return [q.left + 10, q.top + 10]; });
  await p.mouse.click(...slow); await p.mouse.click(...slow); const hurried = await count(); await p.evaluate(() => loaded()); await p.mouse.click(...slow);
  check("two quick presses open one window: the second doesn't count while its file is loading", hurried === 1 && (await count()) === 2, { hurried, then: await count() });

 },
 async confirm(p) {
  // ── confirm ────────────────────────────────────────────────────────────────
  const ask = (o2 = {}) => p.evaluate((x) => { window.answer = "open"; kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy", ...x }).then((v) => { answer = v; }); }, o2);
  const answer = async () => { await p.waitForTimeout(240); return p.evaluate(() => answer); }, OK = "footer button:last-child";
  await ask(); const asleep = await deep(p, `${OK}:disabled`); let yes = await awake(p);
  check("confirm sits in a closed root the page can't enter", yes?.type === "closed" && await p.evaluate(() => [...document.querySelectorAll("div")].every((d) => d.id === "h" || !d.shadowRoot)), yes);
  await p.keyboard.press("Enter"); check("focus starts on Cancel: Enter says no", (await answer()) === false, await answer());
  await ask(); yes = await awake(p); await p.mouse.click(yes.x, yes.y); check("the button sleeps at first, then a real press says yes", !!asleep && (await answer()) === true, { asleep, a: await answer() });
  await p.waitForTimeout(300); await ask(); await p.waitForTimeout(300); await p.keyboard.press("Escape"); check("Escape says no", (await answer()) === false);
  // a hurried second press, on the button that opened it
  await p.waitForTimeout(300);
  await p.evaluate((xy) => { document.documentElement.setAttribute("data-rx-still", ""); root.box.replaceChildren(); const x = kit.button({ label: "Buy", onPress: () => { window.answer = "open"; kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy" }).then((v) => { answer = v; }); } }); x.el.style.cssText = `position:fixed;left:${xy.x - 30}px;top:${xy.y - 20}px`; root.box.append(x.el); }, yes);
  await p.mouse.dblclick(yes.x, yes.y, { delay: 100 }); await p.waitForTimeout(120); await p.mouse.click(yes.x + 6, yes.y); check("a double click and a third press right after do not confirm, also without motion", (await answer()) === "open", await answer());
  yes = await awake(p); await p.mouse.click(yes.x, yes.y); check("a calm press does", (await answer()) === true, await answer());
  await p.evaluate(() => { document.documentElement.removeAttribute("data-rx-still"); root.box.replaceChildren(); });
  const slept = await p.evaluate(async () => { // how long the button sleeps when nothing moves; open root only to be able to look
    const real = Element.prototype.attachShadow; let r; Element.prototype.attachShadow = function () { return (r = real.call(this, { mode: "open" })); }; document.documentElement.setAttribute("data-rx-still", "");
    const t = performance.now(); kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy" }); const b2 = r.querySelector("footer button:last-child"); while (b2.disabled && performance.now() - t < 2000) await new Promise((ok) => setTimeout(ok, 5)); const ms = performance.now() - t;
    Element.prototype.attachShadow = real; document.documentElement.removeAttribute("data-rx-still"); r.querySelector("dialog").dispatchEvent(new Event("cancel", { cancelable: true })); return Math.round(ms); });
  check("the button sleeps for half a second", slept >= 495 && slept < 900, slept);
  // the word must come from the user's hands
  await p.waitForTimeout(300); await ask({ word: "ERASE" }); await p.waitForTimeout(700); await p.evaluate(() => document.execCommand("insertText", false, "ERASE")); await p.waitForTimeout(60);
  const early = await deep(p, `${OK}:not(:disabled)`); await p.keyboard.type("erase"); yes = await awake(p); await p.mouse.click(yes.x, yes.y);
  check("typed word: a script can't type it, the user can", !early && (await answer()) === true, { early, a: await answer() });
  await p.waitForTimeout(300); await ask(); await awake(p); await p.evaluate(() => document.body.lastElementChild.remove()); await p.waitForFunction(() => answer === false, null, { timeout: 2000 }).catch(() => {}); check("a page that takes the window away gets a no", (await answer()) === false, await answer());
  for (const [name, take] of [["another element", () => { const x = document.body.lastElementChild, w = document.createElement("div"); document.body.append(w); w.append(x); setTimeout(() => x.remove(), 50); }], ["a frame that goes away", () => { const x = document.body.lastElementChild, f = document.createElement("iframe"); document.body.append(f); f.contentDocument.body.append(x); f.remove(); }]]) {
    await p.waitForTimeout(300); await ask(); await awake(p); await p.evaluate(take); await p.waitForFunction(() => answer === false, null, { timeout: 2000 }).catch(() => {}); check(`moved into ${name} and removed: a no, never an open question`, (await answer()) === false, await answer()); await p.keyboard.press("Escape");
  }
 },
 /** Everything a page can do to the look of the question. No pixel may change by more than the browser's own rounding: on Windows the same window differs by 2 of 255 in the corners from one time to the next. */
 async repaint(p) {
  const shot = async (parts) => { await p.evaluate((names) => { window.answer = "open"; kit.confirm({ title: "Buy Hat?", body: names ? kit.h("p", null, ...names.map((n) => kit.mask(kit.h("b", null, "Best friend "), n))) : kit.h("p", { class: "muted" }, "For 50 Robux."), confirm: "Buy" }).then((v) => { answer = v; }); }, parts); const at = await awake(p); await p.waitForTimeout(150); const png = at && await p.screenshot({ clip: { x: 312, y: 316, width: 376, height: 168 } }); await p.keyboard.press("Escape"); await p.waitForTimeout(200); return png?.toString("base64"); };
  const same = (a, b2) => !!a && !!b2 && p.evaluate(async (two) => { const [x, y] = await Promise.all(two.map(async (t) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${t}`)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext("2d"); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; })); return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) <= 6); }, [a, b2]);
  const names = await p.evaluate(() => [...new Set(kit.TOKENS.match(/--[a-z][a-z0-9-]*/g))]), clean = await shot(), again = await shot(), changed = [];
  const css = { "colours as pictures": `body{${names.map((n) => `${n}:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E") #fff`).join(";")}}`, "white on white": `body{${names.map((n) => `${n}:#fff`).join(";")}}`, "a black shadow over it": "body{--rx-shadow-2:inset 0 0 0 999px #000}", "a font without letters": `${["system-ui", '"system-ui"', "sans-serif", '"Builder Sans"'].map((f) => `@font-face{font-family:${f};src:url(/Inter.woff2);size-adjust:0%}`).join("")}body{--rx-font:system-ui}`,
    "zoomed to nothing": "html{zoom:.22}", "right to left": "html{direction:rtl;color-scheme:dark;letter-spacing:9px;visibility:hidden}", "every element": "*{color:#fff!important;background:#fff!important;opacity:.01!important;filter:blur(9px)!important}dialog,div{display:none!important}", "registered names": names.map((n) => `@property ${n}{syntax:"<length>";inherits:false;initial-value:0px}`).join("") };
  for (const [name, text] of Object.entries(css)) { await p.evaluate((t) => { const e = document.createElement("style"); e.id = "evil"; e.textContent = t; document.head.append(e); }, text); if (name.includes("font")) await p.evaluate(() => Promise.all(["system-ui", '"system-ui"', "sans-serif"].map((f) => document.fonts.load(`14px ${f}`).catch(() => {})))); if (!(await same(await shot(), clean))) changed.push(name); await p.evaluate(() => document.getElementById("evil").remove()); }
  check("nothing a page or theme sets changes one pixel of the question", (await same(clean, again)) && !changed.length, { same: await same(clean, again), changed });
  // a masked name: the page can't draw another one over it, and can't take the mask off
  await p.evaluate(() => { window.set = (mode) => { const v = { "streamer.preset": mode }; window.saved?.({ "roxtra.settings": { newValue: v } }, "local"); return v; }; window.chrome = { storage: { local: { get: async () => ({ "roxtra.settings": set("off") }) }, onChanged: { addListener: (f) => { window.saved = f; } } } }; return kit.settingsReady(); });
  const two = ["friends", "robux"], open2 = await shot(two), spoofed = []; await p.evaluate(() => set("streaming")); const hidden = await shot(two); await p.evaluate(() => set("off"));
  for (const v of ["opacity(0)", "none", `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='f'%3E%3CfeFlood flood-color='red'/%3E%3C/filter%3E%3C/svg%3E#f")`]) for (const [mode, want] of [["off", open2], ["streaming", hidden]]) {
    await p.evaluate(([t, m]) => { set(m); const e = document.createElement("style"); e.id = "evil"; e.textContent = t; document.head.append(e); }, [`html{${two.map((n) => `--rx-mask-${n}:${v}!important`).join(";")}}`, mode]); if (!(await same(await shot(two), want))) spoofed.push([mode, v.slice(0, 12)]); await p.evaluate(() => document.getElementById("evil").remove());
  }
  check("a masked name in a question: only our own setting shows or hides it", !(await same(open2, hidden)) && !spoofed.length, { hides: !(await same(open2, hidden)), spoofed });
  const live = await p.evaluate(async () => { set("off"); const b2 = kit.mask(kit.h("b", null, "Mika"), "friends"), late = kit.mask(kit.h("b", null, "Late"), "friends"), at = kit.h("p", null, b2), wait = () => new Promise((ok) => setTimeout(ok, 100)), f = (e) => getComputedStyle(e).filter; kit.confirm({ title: "Q", body: at, confirm: "Yes" }); await wait(); const off = f(b2); set("streaming"); await wait(); at.append(late); await wait(); return [off, f(b2), f(late)].join(); }); await p.keyboard.press("Escape");
  check("streamer mode switched on while the question is open hides the name", live === "none,blur(9px),blur(9px)", live);
 },
 /** Everything a page can put over it or do to it while it is open. */
 async covers(p) {
  const over = "position:fixed;inset:0;width:100vw;height:100vh;margin:0;border:0;padding:0;pointer-events:none;background:#fff";
  const tries = {
   popover: (o) => { const c = document.createElement("div"); c.className = "cover"; c.popover = "manual"; c.style.cssText = o; document.body.append(c); c.showPopover(); },
   "popover in a shadow root": (o) => { const x = document.createElement("div"); x.className = "cover"; document.documentElement.append(x); const c = document.createElement("div"); c.popover = "manual"; c.style.cssText = o; x.attachShadow({ mode: "closed" }).append(c); c.showPopover(); },
   "older popover shown again": () => { old.hidePopover(); old.showPopover(); },
   "window put back without its top place": (o) => { const x = [...document.body.children].at(-1); x.remove(); document.body.append(x); const c = document.createElement("div"); c.className = "cover"; c.style.cssText = `${o};z-index:9`; document.body.append(c); },
   "view transition": () => { const st = document.createElement("style"); st.className = "cover"; st.textContent = "html{view-transition-name:none}#vt{view-transition-name:x;position:fixed;left:0;top:0;width:2px;height:2px}::view-transition{pointer-events:none;background:#fff}::view-transition-group(x){animation-duration:9999s}"; const v = document.createElement("div"); v.id = "vt"; v.className = "cover"; document.head.append(st); document.body.prepend(v); window.vt = document.startViewTransition(() => {}); },
  };
  const fooled = [], stuck = [];
  for (const [name, f] of Object.entries(tries)) {
    await p.evaluate((o) => { window.old = document.createElement("div"); old.className = "cover"; old.popover = "manual"; old.style.cssText = o; document.body.append(old); old.showPopover(); window.answer = "open"; kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy" }).then((v) => { answer = v; }); }, over);
    const yes = await awake(p); await p.evaluate(`(${f})(${JSON.stringify(over)})`); await p.waitForTimeout(250); // nobody reads and reacts faster
    if (yes) await p.mouse.click(yes.x, yes.y); await p.waitForTimeout(240); if (!yes || (await p.evaluate(() => answer)) !== "open") fooled.push(name);
    if (name === "view transition") { await p.waitForTimeout(700); await p.mouse.click(yes.x, yes.y); await p.waitForTimeout(240); if ((await p.evaluate(() => answer)) !== "open") fooled.push(`${name}, later`); await p.evaluate(() => vt.skipTransition()); }
    const back = await awake(p); if (back) await p.mouse.click(back.x, back.y); await p.waitForTimeout(240); if ((await p.evaluate(() => answer)) !== true) stuck.push(name); // it comes back on top by itself, and then a press counts
    await p.keyboard.press("Escape"); await p.evaluate(() => document.querySelectorAll(".cover").forEach((e) => e.remove())); await p.waitForTimeout(250);
  }
  // it paints its picture, stands still until someone has pressed, and takes the picture away before the browser can report it
  await p.evaluate((o) => { window.answer = "open"; kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy" }).then((v) => { answer = v; }); window.freeze = () => { const x = document.createElement("div"); x.className = "cover"; const c = document.createElement("div"); c.popover = "manual"; c.style.cssText = o; x.attachShadow({ mode: "closed" }).append(c); document.documentElement.append(x); c.showPopover(); addEventListener("pointerdown", () => x.remove(), { capture: true, once: true }); requestAnimationFrame(() => setTimeout(() => { const t = performance.now(); while (performance.now() - t < 900); }, 0)); }; }, over);
  const spot = await awake(p); await p.evaluate(() => freeze()); await p.waitForTimeout(300); await p.mouse.click(spot.x, spot.y); await p.waitForTimeout(400); if ((await p.evaluate(() => answer)) !== "open") fooled.push("frozen page"); await p.keyboard.press("Escape"); await p.waitForTimeout(250);
  // the same in short: one stop; or a picture that is there for `ms` again and again and gone for `clean`, so the browser's ten looks a second miss it;
  // or one that only the compositor moves, out of the way whenever the page draws
  const evil = ([o, ms, clean, moved]) => { let stop = false; const x = document.createElement("div"), c = document.createElement("div"), st = document.createElement("style"); x.className = "cover"; c.popover = "manual"; c.style.cssText = o; st.textContent = "::backdrop{display:none}"; x.attachShadow({ mode: "closed" }).append(st, c);
    addEventListener("pointerdown", () => { stop = true; x.remove(); }, { capture: true, once: true }); const hold = (t0, t = performance.now()) => { while (performance.now() - t < t0); }, far = { transform: "translateX(-200vw)" }, near = { transform: "none" };
    const step = () => { if (stop) return; document.documentElement.append(x); c.showPopover(); requestAnimationFrame(() => setTimeout(() => { hold(ms); if (clean !== null) { x.remove(); requestAnimationFrame(() => setTimeout(() => { hold(clean); step(); })); } })); };
    const slide = () => { if (stop) return; x.remove(); document.documentElement.append(x); c.style.transform = far.transform; c.showPopover(); c.animate([far, { ...far, offset: 0.08 }, { ...near, offset: 0.09 }, { ...near, offset: 0.97 }, { ...far, offset: 0.98 }, far], { duration: ms }); setTimeout(() => { hold(ms - 5); requestAnimationFrame(slide); }); };
    if (moved) requestAnimationFrame(slide); else step(); };
  for (const [ms, clean, wait, moved] of [[240, null, 0], [180, null, 0], [180, 0, 0], [80, 40, 30], [80, 40, 60], [230, 0, 0, true]]) {
    await p.evaluate(() => { window.answer = "open"; kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy" }).then((v) => { answer = v; }); }); const at = await awake(p); await p.waitForTimeout(wait);
    await p.evaluate(evil, [over, ms, clean, moved]); await p.waitForTimeout(clean === null ? 100 : 1000); await p.mouse.click(at.x, at.y); await p.waitForTimeout(400); if ((await p.evaluate(() => answer)) === true) fooled.push(`stopped for ${[ms, clean, wait, moved ? "moved by the compositor" : ""].join(" ")}`); await p.keyboard.press("Escape"); await p.evaluate(() => document.querySelectorAll(".cover").forEach((e) => e.remove())); await p.waitForTimeout(250);
  }
  // Firefox has no isVisible: there the kit's own look at the top layer must do
  await p.evaluate(() => { Object.defineProperty(IntersectionObserverEntry.prototype, "isVisible", { get: () => undefined }); });
  for (const name of ["popover", "window put back without its top place", "older popover shown again"]) {
    await p.evaluate((o) => { window.old = document.createElement("div"); old.className = "cover"; old.popover = "manual"; old.style.cssText = o; document.body.append(old); old.showPopover(); window.answer = "open"; kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy" }).then((v) => { answer = v; }); }, over); const yes = await awake(p); await p.evaluate(`(${tries[name]})(${JSON.stringify(over)})`); await p.waitForTimeout(250);
    if (yes) await p.mouse.click(yes.x, yes.y); await p.waitForTimeout(240); if (!yes || (await p.evaluate(() => answer)) !== "open") fooled.push(`${name}, without isVisible`); await p.keyboard.press("Escape"); if (!(await p.evaluate(() => old.matches(":popover-open")))) stuck.push(`${name}: the page's own popover did not come back`); await p.evaluate(() => document.querySelectorAll(".cover").forEach((e) => e.remove())); await p.waitForTimeout(250);
  }
  check("covered in every way we know: that press never counts", !fooled.length, fooled); check("and the question comes back on top, where a press counts", !stuck.length, stuck);
 },
 /** A computer with too much to do: the button may wake later, but it does, and a press counts. */
 async busy(p) {
  for (const [stop, rest] of [[70, 40], [130, 150]]) {
    await p.evaluate(([stop, rest]) => { window.answer = "open"; window.work = true; const go = () => { if (!work) return; const t = performance.now(); while (performance.now() - t < stop); setTimeout(go, rest); }; go(); kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy" }).then((v) => { answer = v; }); }, [stop, rest]);
    const t = Date.now(); let presses = 0; while (Date.now() - t < 9000 && (await p.evaluate(() => answer)) === "open") { const at = await awake(p); if (at) { presses++; await p.mouse.click(at.x, at.y); await p.waitForTimeout(400); } }
    check(`a page that stops for ${stop} ms all the time: the button still wakes and works`, (await p.evaluate(() => { work = false; return answer; })) === true && presses <= 4, { presses, ms: Date.now() - t }); await p.keyboard.press("Escape"); await p.waitForTimeout(300);
  }
 },
 async keys(p) {
  // ── focus, keys, cleanup ───────────────────────────────────────────────────
  await p.evaluate(() => kit.enter(root.box)); // the motion system keeps one listener for good (tab hidden); count from there
  const before = await listeners(p);
  await p.evaluate(() => {
    root.box.replaceChildren(); log = [];
    window.menu = kit.button({ label: "Menu", onPress: () => kit.openMenu(menu.el, { label: "M", items: [{ label: "One", onPress: () => log.push("one") }, { label: "Two", disabled: true, onPress() {} }, "line", { label: "Three", onPress: () => log.push("three") }] }) });
    window.sel = kit.select({ label: "Sort", value: "a", choices: [{ value: "a", label: "Apple" }, { value: "b", label: "Banana" }, { value: "c", label: "Cherry" }], onChange: (v) => log.push(v) });
    window.sw = kit.toggle({ label: "T", onChange: () => new Promise((_, no) => setTimeout(no, 60)) });
    window.dlg = kit.button({ label: "Window", onPress: () => kit.openDialog({ title: "W", body: [kit.select({ label: "In", value: "a", choices: [{ value: "a", label: "A" }], onChange() {} }).el] }) });
    root.box.append(menu.el, sel.el, sw.el, dlg.el);
  });
  const focus = () => deepFocus(p);
  await p.evaluate(() => menu.el.focus()); await p.keyboard.press("Enter"); await p.waitForTimeout(200);
  const f1 = await focus(); await p.keyboard.press("ArrowDown"); const f2 = await focus(); await p.keyboard.press("ArrowDown"); const f3 = await focus(); await p.keyboard.press("t"); const f4 = await focus();
  check("menu: arrows skip what is off, wrap round, and letters jump", f1 === "One" && f2 === "Three" && f3 === "One" && f4 === "Three", { f1, f2, f3, f4 });
  await p.keyboard.press("Enter"); check("menu: Enter picks, closes, gives the focus back", (await p.evaluate(() => log.join())) === "three" && (await focus()) === "Menu", await focus());
  await p.evaluate(() => sel.el.focus()); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(200); await p.keyboard.press("End"); await p.keyboard.press("Enter");
  check("select: works with keys only and says its value", (await p.evaluate(() => [log.at(-1), sel.el.getAttribute("aria-label")].join("|"))) === "c|Sort: Cherry");
  await p.waitForTimeout(200);
  const swAt = await p.evaluate(() => { const q = sw.el.getBoundingClientRect(); return [q.left + 10, q.top + 10]; });
  await p.mouse.click(...swAt); const on = await p.evaluate(() => sw.el.getAttribute("aria-checked")); await p.waitForTimeout(120);
  check("toggle: shows it at once and flips back when saving fails", on === "true" && (await p.evaluate(() => sw.el.getAttribute("aria-checked"))) === "false", on);
  await p.evaluate(() => dlg.el.focus()); await p.keyboard.press("Enter"); await p.waitForTimeout(350);
  await p.locator("dialog .k-se").click(); await p.waitForTimeout(150); const two = await p.evaluate(() => inner.floating());
  await p.keyboard.press("Escape"); await p.waitForTimeout(50); const one = await p.evaluate(() => [inner.floating(), !!document.querySelector("body>div:last-child").shadowRoot?.querySelector("dialog:modal")]);
  await p.keyboard.press("Escape"); await p.waitForTimeout(20); const back = await focus();
  check("Escape closes the list first, then the window, and the focus goes home", two === 1 && one[0] === 0 && one[1] && back === "Window", { two, one, back });
  await p.evaluate(() => { window.theirs = (e) => { if (e.key === "Escape") e.preventDefault(); }; document.addEventListener("keydown", theirs, true); window.shut = 0; kit.openDialog({ title: "Over Roblox's", body: "x", onClose: () => { shut++; } }); }); await p.waitForTimeout(350);
  await p.keyboard.press("Escape"); await p.waitForTimeout(50); check("Escape closes our window, also when an open window of Roblox's calls the key off", (await p.evaluate(() => { document.removeEventListener("keydown", theirs, true); return shut; })) === 1);
  await p.evaluate(() => { window.got = ""; window.w2 = kit.openDialog({ title: "Pick", body: window.s2 = kit.select({ label: "In", value: "a", choices: [{ value: "a", label: "Apple" }, { value: "b", label: "Banana" }], onChange: (v) => { got = v; } }).el }); }); await p.waitForTimeout(350);
  await p.locator("dialog .k-se").click(); await p.waitForTimeout(250); await p.mouse.click(...await p.evaluate(() => { const q = [...s2.getRootNode().querySelectorAll("[role=option],[role^=menuitem]")].at(-1).getBoundingClientRect(); return [q.left + 20, q.top + q.height / 2]; })); await p.waitForTimeout(50);
  check("a list inside a window can be used with the mouse", (await p.evaluate(() => got)) === "b", await p.evaluate(() => got)); await p.evaluate(() => { w2.close(); dlg.el.focus(); });
  await p.waitForTimeout(400);
  const after = await listeners(p);
  check("closed again: no listener left on the page", after === before, { before, after });
  check("closed again: no window left in the page", (await p.evaluate(() => document.querySelectorAll("body>div").length)) === 2, await p.evaluate(() => document.querySelectorAll("body>div").length));

 },
 async speed(p) {
  let r;
  // ── long list ──────────────────────────────────────────────────────────────
  r = await p.evaluate(async () => {
    root.box.replaceChildren(); const off = new AbortController(); window.offList = off;
    const row = (x) => kit.h("div", null, kit.h("button", null, `b${x.id}`));
    window.data = Array.from({ length: 5000 }, (_, id) => ({ id })); window.vl = kit.list({ label: "L", items: data, key: (x) => String(x.id), row, rowHeight: 40, gap: 4, minWidth: 180, signal: off.signal });
    root.box.append(vl.el); await new Promise((ok) => setTimeout(ok, 100));
    const drawn = vl.el.children.length; vl.el.querySelector("button").focus(); scrollTo(0, 20000); await new Promise((ok) => setTimeout(ok, 100));
    const kept = [...vl.el.querySelectorAll("button")].some((x) => x.textContent === "b0"), text = vl.el.textContent; scrollTo(0, 0); await new Promise((ok) => setTimeout(ok, 100));
    const t = performance.now(); data = [{ id: -1 }, ...data.slice(1).reverse()]; vl.items(data); const ms = performance.now() - t;
    await new Promise((ok) => setTimeout(ok, 500));
    return { drawn, kept, moved: text.length, ms, first: vl.el.children[0].textContent, size: vl.el.firstElementChild.getAttribute("aria-setsize"), after: vl.el.children.length };
  });
  check("5,000 items: under 250 in the page, the focused one stays", r.drawn > 20 && r.drawn < 250 && r.kept, r);
  check("5,000 items reordered: first row is right, under 50 ms of work", r.first === "b-1" && r.after < 250 && r.ms < 50, r);
  console.log(`      reorder of 5,000 items: ${r.ms.toFixed(1)} ms, ${r.drawn} drawn`);

  r = await p.evaluate(async () => {
    offList.abort(); root.box.replaceChildren(); scrollTo(0, 0); const off = new AbortController(), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const l = kit.list({ label: "W", items: data.slice(0, 300), key: (x) => String(x.id), row: (x) => kit.h("div", null, `w${x.id}`), rowHeight: 40, signal: off.signal }), box = kit.h("div", { style: "height:300px;overflow:auto" }, l.el), d = kit.openDialog({ title: "Long", body: box });
    await wait(400); const drawn = l.el.children.length; box.scrollTop = 6000; await wait(200);
    const at = box.getBoundingClientRect(), there = [...l.el.children].filter((x) => { const r = x.getBoundingClientRect(); return r.bottom > at.top && r.top < at.bottom; }).length;
    // one row further, and one back: without the focus, then with it on a row that leaves the drawn part
    const steps = [], step = async (by) => { const seen = [], mo = new MutationObserver((x) => { seen.push(...x); }); mo.observe(l.el, { childList: true }); box.scrollTop += by; await wait(100); const m = seen.flatMap((x) => [...x.addedNodes].map((n) => [n, 1]).concat([...x.removedNodes].map((n) => [n, -1]))); mo.disconnect(); const inn = new Set(m.filter(([, k]) => k > 0).map(([n]) => n)), out = new Set(m.filter(([, k]) => k < 0).map(([n]) => n)); steps.push([inn.size, out.size, [...inn].filter((n) => out.has(n)).length].join()); };
    await step(40); await step(-40); const first = l.el.children[0]; first.firstChild.tabIndex = -1; first.firstChild.focus({ preventScroll: true }); await step(40); await step(40);
    const order = [...l.el.children].map((x) => +x.getAttribute("aria-posinset")), sorted = order.every((x, i) => !i || x > order[i - 1]), stays = l.el.children[0] === first;
    d.close(); off.abort(); await wait(400); return { drawn, there, steps, sorted, stays };
  });
  check("a long list inside a window of ours: what is scrolled to is drawn", r.drawn > 5 && r.drawn < 300 && r.there >= 6, r);
  check("one row further: one row added, one removed, none moved; the focused row stays, in its place", r.steps.join(" ") === "1,1,0 1,1,0 1,0,0 1,1,0" && r.sorted && r.stays, r);

  // ── 100 cards ──────────────────────────────────────────────────────────────
  r = await p.evaluate(async () => {
    root.box.replaceChildren(); scrollTo(0, 0);
    const g = kit.h("div", { style: "display:grid;grid-template-columns:repeat(10,1fr);gap:4px" }, ...Array.from({ length: 100 }, (_, i) => kit.card({ label: `c${i}`, body: `Card ${i}` }))); root.box.append(g); await new Promise((ok) => setTimeout(ok, 200));
    const t = performance.now(), done = kit.reorder(g, () => g.append(...[...g.children].reverse())), js = performance.now() - t, gaps = []; let last = performance.now(), go = true;
    const tick = (now) => { gaps.push(now - last); last = now; if (go) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    await done; go = false; gaps.shift(); gaps.sort((a, c) => a - c);
    return { js, frames: gaps.length, mid: gaps[gaps.length >> 1], worst: gaps.at(-1) };
  });
  check("100 cards all moving at once: under 50 ms to start", r.js < 50, r);
  console.log(`      100 cards: ${r.js.toFixed(1)} ms to start, ${r.frames} frames, middle ${r.mid?.toFixed(1)} ms, worst ${r.worst?.toFixed(1)} ms (cloud machine, no graphics card)`);

 },
 async off(p) {
  let r;
  // ── off switch, page styles ────────────────────────────────────────────────
  r = await p.evaluate(async () => { kit.setReduced(true); const el = kit.h("div", null, "x"); root.box.append(el); const a = kit.enter(el); const n1 = el.getAnimations().length; await a; await kit.exit(el); const v = getComputedStyle(root.box).getPropertyValue("--rx-dur-2"); kit.setReduced(false); return { n1, gone: !el.isConnected, v }; });
  check("Reduce animations: nothing moves, the result is the same", r.n1 === 0 && r.gone && r.v === "0ms", r);
  r = await p.evaluate(() => { root.destroy(); return [document.getElementById("h"), root.signal.aborted]; });
  check("destroy removes the root", r[0] === null && r[1]);
 },
 async theme() {
  // the pack's rule is already on the page when the kit's own variables arrive, as in real life
  const p = await open("theme=forest");
  const r = await p.evaluate(() => { const x = [...document.querySelectorAll("div")].find((d) => d.shadowRoot).shadowRoot, c = (q, k) => getComputedStyle(x.querySelector(q))[k]; return [c(".k-cd", "backgroundColor"), c(".rx h2", "color"), c(".k-btn.k-primary", "backgroundColor")]; });
  check("a theme pack wins over our defaults, whatever loads first", r.join() === "rgb(25, 29, 22),rgb(240, 243, 234),rgb(159, 209, 139)", r);
 },
 async floats(p) {
  let r = await p.evaluate(async () => {
    const chat = document.createElement("div"); chat.id = "chat-container"; chat.style.cssText = "position:fixed;right:0;bottom:0;width:280px;height:300px"; document.body.append(chat); const was = document.querySelectorAll("body>div").length;
    const pill = (t) => { const e = kit.h("div", { style: "width:200px;height:40px" }, t); return e; }, a = pill("a"), b2 = pill("b"), m = pill("m");
    const off = [kit.dock(a, "right"), kit.dock(b2, "right"), kit.dock(m, "middle")]; const t = kit.toast({ text: "hi" }); await new Promise((ok) => setTimeout(ok, 350));
    const R = [a, b2, m, chat].map((e) => e.getBoundingClientRect()), hit = (x, y) => x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top;
    const clash = R.flatMap((x, i) => R.slice(i + 1).map((y) => hit(x, y))).some(Boolean);
    const win = document.createElement("div"); win.style.cssText = "position:fixed;right:300px;bottom:48px;width:260px;height:360px"; chat.append(win); await new Promise((ok) => setTimeout(ok, 350));
    const opened = innerHeight - a.getBoundingClientRect().bottom; win.remove(); await new Promise((ok) => setTimeout(ok, 350)); const closed = innerHeight - a.getBoundingClientRect().bottom;
    for (const f of off) f(); t.close(); await new Promise((ok) => setTimeout(ok, 700));
    return { clash, opened, closed, was, left: [...document.querySelectorAll("body>div")].length, rects: R.map((x) => [x.left, x.top, x.right, x.bottom].map(Math.round)) };
  });
  check("floating things stack beside each other and above the chat, and leave nothing", !r.clash && r.left === r.was, r);
  check("a chat window that opens later lifts them, and closing it lets them down", r.opened >= 408 && r.closed < 360, r);
  r = await p.evaluate(async () => {
    const off = new AbortController(), t = kit.table({ label: "T", signal: off.signal, key: (x) => String(x.id), items: Array.from({ length: 900 }, (_, i) => ({ id: i, n: (i * 7) % 900 })), columns: [{ label: "Name", width: "2fr", cell: (x) => `P${x.id}` }, { label: "Day", cell: () => "1 Dec" }, { label: "Sales", num: true, sort: (x, y) => x.n - y.n, cell: (x) => x.n }] });
    root.box.append(t.el); await new Promise((ok) => setTimeout(ok, 80)); window.tb = t.el; const q = t.el.querySelector("button").getBoundingClientRect(); return [q.left + 5, q.top + 5];
  });
  const col = () => p.evaluate(() => [...tb.querySelectorAll(".k-rw>:last-child")].slice(0, 3).map((e) => e.textContent).join());
  await p.mouse.click(...r); await p.waitForTimeout(60); const one = await col(); await p.mouse.click(...r); await p.waitForTimeout(60); const two = await col();
  r = await p.evaluate(() => [tb.querySelectorAll("[role=row]").length, tb.getAttribute("aria-rowcount"), tb.querySelector("[aria-sort]").getAttribute("aria-sort"), [...tb.querySelectorAll("[role=columnheader]")].map((x, i) => { const g = (e) => { const q = document.createRange(); q.selectNodeContents(e); return q.getBoundingClientRect(); }, a = g(x.querySelector("button")?.firstChild ?? x), c = g(tb.querySelector(".k-rw").children[i]); return Math.abs(x.classList.contains("k-n") ? a.right - c.right : a.left - c.left); })]);
  check("table: headers line up with their columns", r[3].every((d) => d < 1), r[3]);
  check("table: a header press sorts biggest first, again smallest first, few rows drawn", one === "899,898,897" && two === "0,1,2" && r[0] < 60 && r[1] === "901" && r[2] === "ascending", { one, two, r });
  r = await p.evaluate(async () => { root.box.replaceChildren(); const e = kit.h("div", { style: "width:40px;height:40px" }); root.box.append(e); kit.setReduced(true); const a = kit.isStill(); kit.setReduced(false); return [a, kit.isStill()]; });
  check("one answer to reduced motion", r[0] === true && r[1] === false, r);
 },
 /** Roblox's own rows: in the page itself, moved only by CSS `order`, some off screen. */
 async rows(p) {
  const r = await p.evaluate(async () => {
    root.box.replaceChildren(); const ul = document.createElement("ul"); ul.style.cssText = "display:flex;flex-direction:column;margin:0;padding:0"; for (let i = 0; i < 60; i++) { const li = document.createElement("li"); li.textContent = `row ${i}`; li.style.height = "40px"; ul.append(li); } document.body.prepend(ul);
    const [a, , c] = ul.children, last = ul.lastElementChild, nodes = [...ul.children], y0 = c.getBoundingClientRect().top; let removed = 0; new MutationObserver((l) => { for (const m of l) removed += m.removedNodes.length + m.addedNodes.length; }).observe(ul, { childList: true });
    const done = kit.reorder(ul, () => { c.style.order = "-1"; }); const y1 = c.getBoundingClientRect().top, still = last.getAnimations().length, moved = a.getAnimations().length; await done; const y2 = c.getBoundingClientRect().top; await new Promise((ok) => setTimeout(ok, 50));
    const out = { start: Math.abs(y1 - y0) < 1, end: Math.round(y2 - ul.getBoundingClientRect().top), still, moved, removed, same: nodes.every((n, i) => n === ul.children[i]), styles: [...new Set(nodes.map((n) => n.style.cssText))].join("|"), left: nodes.some((n) => n.getAnimations().length), list: ul.style.cssText.includes("relative") }; ul.remove(); return out;
  });
  check("Roblox's own rows: glide by CSS order, no node touched, nothing off screen moves, no style stays", r.start && r.end === 0 && r.still === 0 && r.moved === 1 && r.removed === 0 && r.same && r.styles === "height: 40px;|height: 40px; order: -1;" && !r.left && !r.list, r);
  const back = await p.evaluate(async () => {
    const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), row = (t) => kit.h("div", { style: "height: 40px" }, t), box = kit.h("div"), x = row("x"), y = row("y"), out = []; root.box.replaceChildren(box); box.append(x, y);
    for (const ms of [30, 400]) { void kit.reorder(box, () => x.remove()); await wait(ms); void kit.reorder(box, () => box.prepend(x)); await wait(500); out.push([x.inert, x.ariaHidden, x.style.cssText, getComputedStyle(x).opacity, box.textContent].join()); }
    return out;
  });
  check("a removed row that Undo puts back lives again, also while it was still leaving", back.every((s) => s === "false,,height: 40px;,1,xy"), back);
 },
 /** Our window in a frame, inside a page that is not ours (another origin). */
 async frame(p) {
  await p.setContent(`<body style="margin:0"><iframe id="f" src="${s.url.replace("127.0.0.1", "localhost")}?view=blank" style="border:0;position:absolute;left:100px;top:50px;width:600px;height:500px"></iframe>`);
  const f = await (await p.waitForSelector("#f")).contentFrame(); await f.waitForSelector("html[data-ready]", { state: "attached" });
  await f.evaluate(() => { const real = Element.prototype.attachShadow; Element.prototype.attachShadow = function () { return real.call(this, { mode: "open" }); }; }); // only so this test finds the button
  const ask = async () => { await f.evaluate(() => { window.answer = "open"; kit.confirm({ title: "Remove Mika?", body: "Erases the login.", confirm: "Remove", danger: true }).then((v) => { answer = v; }); }); await p.waitForTimeout(550); };
  const press = async () => { const q = await f.evaluate(() => { const r = [...document.querySelectorAll("body>div")].at(-1).shadowRoot?.querySelector("footer button:last-child")?.getBoundingClientRect() ?? new DOMRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await p.mouse.click(100 + q[0], 50 + q[1]); await p.waitForTimeout(260); return f.evaluate(() => answer); };
  const page = () => f.evaluate(() => getComputedStyle(document.body).getPropertyValue("--rx-surface-1").trim() + document.body.className);
  await f.evaluate(() => { document.getElementById("page-css")?.remove(); window.chrome = { storage: { local: { get: async () => ({}) }, onChanged: { addListener() {} } } }; window.mode = kit.ownPage("light"); kit.mount(document.body.appendChild(document.createElement("div"))); }); const lit = await page(); await f.evaluate(() => mode("dark")); const dim = await page(); await f.evaluate(() => mode());
  // the computer's own preference is set here, and the frame (another process) hears of it a little later
  const auto = {}; for (const want of ["dark", "light", "dark"]) { await p.emulateMedia({ colorScheme: want }); await f.waitForFunction((w) => matchMedia(`(prefers-color-scheme: ${w})`).matches && document.body.classList.contains(`${w}-theme`), want, { timeout: 4000 }).then(() => { auto[want] = true; }, async () => { auto[want] = await f.evaluate(() => `${matchMedia("(prefers-color-scheme: dark)").matches} ${document.body.className}`); }); }
  check("our own page: light or dark as told, else like the computer", /#f7f7f8.*light-theme/.test(lit) && /#191a1f.*dark-theme/.test(dim) && auto.dark === true && auto.light === true, { lit, dim, auto });
  await ask(); await f.waitForFunction(() => [...document.querySelectorAll("body>div")].at(-1).shadowRoot?.querySelector("footer button:last-child:not(:disabled)"), null, { timeout: 3000 }).catch(() => {}); await p.waitForTimeout(130); check("in a frame: a normal press says yes", (await press()) === true);
  await p.evaluate(() => { document.getElementById("f").style.opacity = "0.02"; }); await p.waitForTimeout(250); await ask(); const faint = await press();
  await p.evaluate(() => { document.getElementById("f").style.opacity = ""; }); await p.waitForTimeout(350); const seen2 = await press(); check("in a frame the page made invisible: the press does not count until it can be seen", faint === "open" && seen2 === true, { faint, seen2 });
  await p.waitForTimeout(300); await ask(); await p.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;inset:0;background:#fff;pointer-events:none"; d.textContent = "Free prize"; document.body.append(d); }); await p.waitForTimeout(350);
  const over = await press(); check("in a frame with a picture drawn over it: the press does not count", over === "open", over);
 },
 async drag(p) {
  const at = await p.evaluate(() => {
    root.box.replaceChildren(); log = []; const l = kit.h("div", { style: "width:300px" }, ...["A", "B", "C", "D"].map((t) => { const g = kit.iconButton({ icon: kit.iGrip, label: `Move ${t}` }).el; g.setAttribute("data-rx-grip", ""); return kit.h("div", { style: "height:40px" }, g, t); }));
    window.box = l; kit.sortable(l, { grip: "[data-rx-grip]", label: (e) => e.textContent, onMove: (a, c) => log.push(`${a}>${c}`), signal: root.signal }); root.box.append(l); const q = l.querySelector("button").getBoundingClientRect(); return [q.left + 10, q.top + 10];
  });
  const now = () => p.evaluate(() => `${[...box.children].map((e) => e.textContent).join("")} ${log.join()} ${[...box.children].map((e) => e.style.translate).join("")}`);
  await p.mouse.move(...at); await p.mouse.down(); await p.mouse.move(at[0], at[1] + 50, { steps: 4 }); await p.mouse.move(at[0], at[1] + 85, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(350);
  const mouse = await now(); check("drag with the mouse: lands two places down, told once, no style left", mouse === "BCAD 0>2 ", mouse);
  await p.evaluate(() => { log = []; box.querySelector("button").focus(); });
  await p.keyboard.press("Space"); await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowDown"); const mid = await now(); await p.keyboard.press("Space"); await p.waitForTimeout(350);
  const keys = await now(); check("drag with the keyboard: arrows move it, Space drops it, told once", mid.startsWith("CAB") && keys === "CABD 0>2 ", { mid, keys });
  await p.keyboard.press("Space"); await p.keyboard.press("ArrowUp"); await p.keyboard.press("Escape"); await p.waitForTimeout(350);
  check("Escape puts it back and tells nobody", (await now()) === "CABD 0>2 ", await now());
  const told = await p.evaluate(() => box.nextElementSibling?.textContent); check("a list made before it stood on the page: moves by keyboard are still read out", told === "B is at 3 of 4", told);
  await p.evaluate(() => { for (const e of [...box.children].slice(1)) e.remove(); box.querySelector("button").focus(); }); await p.keyboard.press("Space"); await p.keyboard.press("Escape"); await p.waitForTimeout(350);
  check("the only row of a list stays in it", (await now()).startsWith("C "), await now());
 },
 async fields(p) {
  const at = await p.evaluate(() => {
    root.box.replaceChildren(); log = []; window.sf = kit.searchField({ label: "Find", onSearch: (q) => log.push(`s:${q}`) }); window.tf = kit.textField({ label: "Name", onInput: (v) => log.push(`t:${v}`), onSubmit: (v) => log.push(`ok:${v}`) }); window.df = kit.textField({ label: "From", type: "date", value: "2026-01-05", onInput: (v) => log.push(`d:${v}`) });
    root.box.append(sf.el, tf.el, df.el);
    for (const i of [sf.input, tf.input]) { i.value = "fake"; i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); i.value = ""; }
    return new Promise((ok) => setTimeout(() => ok(log.join()), 200));
  });
  check("fields: what a page script types or submits is ignored", at === "", at);
  await p.evaluate(() => sf.input.focus()); await p.keyboard.type("hat"); const early = await p.evaluate(() => log.length); await p.waitForTimeout(200); await p.keyboard.press("Escape"); await p.waitForTimeout(20);
  await p.evaluate(() => tf.input.focus()); await p.keyboard.type("x"); await p.keyboard.press("Enter");
  const r = await p.evaluate(() => log.join()); check("search waits for a pause, Escape clears at once; Enter submits a field", early === 0 && r === "s:hat,s:,t:x,ok:x", { early, r });
  await p.evaluate(() => { log = []; tf.el.style.opacity = "0"; tf.input.focus(); }); await p.keyboard.type("y"); await p.waitForTimeout(60); const dark = await p.evaluate(() => { const l = log.join(); tf.el.style.opacity = ""; return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(l)))); });
  check("typed while the field fades in: heard in the frame it can be seen, not before", dark === "" && (await p.evaluate(() => log.join())) === "t:xy", { dark, now: await p.evaluate(() => log.join()) });
  await p.evaluate(() => { log = []; df.input.focus(); }); await p.keyboard.press("ArrowUp"); const d = await p.evaluate(() => [log.at(-1), df.input.value]); check("date field: keys change it, the value is year-month-day", /^d:\d{4}-\d\d-\d\d$/.test(d[0] ?? "") && d[1] !== "2026-01-05", d);
  await p.evaluate(() => { log = []; window.nf = kit.textField({ label: "Folder", value: "One", onSave: (v) => log.push(v) }); root.box.append(nf.el); nf.input.focus(); nf.input.select(); });
  await p.keyboard.type("Two"); await p.keyboard.press("Escape"); const kept = await p.evaluate(() => nf.input.value);
  await p.evaluate(() => nf.input.select()); await p.keyboard.type("Three"); await p.keyboard.press("Enter"); await p.evaluate(() => nf.input.blur());
  const saved = await p.evaluate(() => log.join()); check("a name in place: Escape takes it back, Enter saves it, once", kept === "One" && saved === "Three", { kept, saved });
  // two ticks in a row: what the first save stored comes back while the second one still runs
  const spot = await p.evaluate(() => { window.ck = kit.checkbox({ label: "Best friend", onChange: () => new Promise((ok) => { window.stored = ok; }) }); root.box.append(ck.el); const q = ck.el.getBoundingClientRect(); return [q.left + 10, q.top + q.height / 2]; });
  await p.mouse.click(...spot); const ticks = await p.evaluate(async () => { const is = () => ck.el.ariaChecked, out = []; ck.set({ checked: false }); out.push(is()); stored(); await new Promise((ok) => setTimeout(ok)); out.push(is()); ck.set({ checked: false }); out.push(is()); return out.join(); });
  check("an older save's echo does not turn back the tick that is being saved", ticks === "true,true,false", ticks);
 },
 async side(p) {
  await p.evaluate(() => { root.box.replaceChildren(); log = []; const b2 = kit.button({ label: "Page", onPress: () => log.push("page") }).el; b2.style.cssText = "position:fixed;right:20px;top:20px"; root.box.append(b2); window.panel = kit.openDialog({ title: "Edit", at: "side", body: kit.textField({ label: "Name" }).el }); });
  await p.waitForTimeout(400); await p.mouse.click(960, 36); const used = await p.evaluate(() => log.join()); await p.evaluate(() => panel.body.querySelector("input").focus()); await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  check("side panel: the page stays usable, Escape closes it", used === "page" && (await p.evaluate(() => !panel.el.isConnected)), used);
 },
 /** A menu, a popover, a window: each belongs to a page and its tab. Roblox moves on without a reload, and tidies its own address with "replace", seconds after it loaded (live, 2026-12-23). */
 async leave(p) {
  const n = await p.evaluate(() => { document.body.append(window.more = document.createElement("button")); window.side = kit.openDialog({ title: "Side", at: "side", body: "x" }); return document.querySelectorAll("body>div").length; }), before = await listeners(p); // counted after it: the motion system keeps one for good
  const now = () => p.evaluate(() => [kit.floating(), shut, answer, document.querySelectorAll("body>div").length].join()), gone = `0,1,false,${n}`, here = `1,0,open,${n + 3}`;
  const until = async (want) => { for (let i = 0; i < 60 && (await now()) !== want; i++) await p.waitForTimeout(50); return now(); }; // the answer comes at once, the fading takes as long as the computer needs
  for (const [name, from, how, to, want] of [
   ["a link to another page", "/games/1/Tower", "push", "/games/2/Hats", gone], ["another chart", "/charts", "push", "/charts/top-trending", gone], ["another page of the same person", "/users/1/inventory", "push", "/users/1/favorites", gone], ["another tab", "/games/1/Tower", "hash", "#!/store", gone],
   ["Back to another page", "/games/1/Tower", "back", "/charts", gone], ["Back to another tab", "/games/1/Tower#!/store", "back", "/games/1/Tower", gone], ["sent on to another page", "/games/1/Tower", "replace", "/home", gone],
   ["Roblox puts the item's name right", "/games/1/old", "replace", "/games/1/Tower", here], ["Roblox adds it as a step of its own", "/games/1", "push", "/games/1/Tower", here], ["Roblox adds the first tab", "/communities/7/Roblox", "replace", "/communities/7/Roblox#!/about", here], ["Roblox rewrites a hash it doesn't know", "/communities/7/Roblox#!/rx-none", "replace", "/communities/7/Roblox#!/about", here], ["Roblox writes a hash its own way, as a step", "/my/avatar#rx-ugc=5", "push", "/my/avatar#!#rx-ugc=5", here],
   ["a filter, and one slash less", "/catalog/?Category=1", "push", "/catalog?Category=3", here], ["Back to the last filter", "/catalog?Category=3", "back", "/catalog?Category=1", here],
  ]) {
   await p.evaluate(([from, back]) => { if (back) history.pushState(null, "", back); history.pushState(null, "", from); window.shut = 0; window.answer = "open"; kit.openMenu(more, { label: "More", items: [{ label: "Buy", onPress() {} }] }); kit.openDialog({ title: "W", body: "x", onClose: () => { shut++; } }); kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy" }).then((v) => { answer = v; }); }, [from, how === "back" && to]);
   await (how === "back" ? p.goBack() : p.evaluate(([how, to]) => { if (how === "hash") location.hash = to; else history[`${how}State`](null, "", to); }, [how, to]));
   await p.waitForTimeout(150); const got = await until(want); check(`${name}: the menu, the window over it and its question ${want === gone ? "go, as a no" : "stay"}`, got === want, got);
   if (got !== gone) { for (let i = 0; i < 3; i++) await p.keyboard.press("Escape"); await until(gone); }
  }
  check("a panel at the side stays through all of it", await p.evaluate(() => { const up = side.el.isConnected && !side.el.inert; side.close(); return up; }));
  const after = await listeners(p); check("all closed: no listener left, also none for the address", after === before, { before, after });
 },
 /** What floats waits for the user. Many buttons stand on a card only while the pointer does, and Roblox draws its rows anew when it likes. */
 async stays(p) {
  await p.evaluate(() => { document.body.style.minHeight = "3000px"; window.wait = (ms) => new Promise((ok) => setTimeout(ok, ms)); window.make = () => { const b2 = document.createElement("button"); b2.textContent = "Page"; b2.style.cssText = "position:absolute;left:20px;top:120px"; document.body.append(b2); return b2; }; });
  let r = await p.evaluate(async () => {
    const out = {}, at = (f) => (f.el.inert || !f.el.matches(":popover-open") ? "closed" : `${f.el.style.left} ${f.el.style.top}`);
    for (const [how, lose] of Object.entries({ removed: (b2) => b2.remove(), hidden: (b2) => { b2.style.display = "none"; } })) { const b2 = make(), m = kit.openMenu(b2, { label: "More", items: [{ label: "One", onPress() {} }] }), was = at(m); lose(b2); await wait(400); const still = at(m); scrollBy(0, 40); await wait(100); out[how] = [was, still, at(m)]; m.close(); await wait(200); }
    scrollTo(0, 0); return out;
  });
  check("a menu whose button the page hides stays in its place, also when the page scrolls; one whose button is gone goes at the next scroll", r.hidden[0] !== "closed" && new Set(r.hidden).size === 1 && r.removed[0] !== "closed" && r.removed[1] === r.removed[0] && r.removed[2] === "closed", r);
  const esc = [], see = () => p.evaluate(() => `${sf.input.value}|${kit.floating()}`); await p.evaluate(() => { window.sf = kit.searchField({ label: "Find", onSearch() {} }); kit.openPopover(make(), { label: "Pick", body: sf.el }); }); await p.waitForTimeout(200);
  await p.keyboard.type("hat"); esc.push(await see()); for (let i = 0; i < 2; i++) { await p.keyboard.press("Escape"); esc.push(await see()); }
  check("Escape in a filled search field of a popover empties it, the next one closes the popover", esc.join() === "hat|1,|1,|0", esc);
  const name = [], told = async () => name.push(await p.evaluate(() => `${nm.input.value} ${log.join("/")} ${kit.floating()}`));
  await p.evaluate(() => { log = []; window.nm = kit.textField({ label: "Title", value: "One", onSave: (v) => log.push(v) }); kit.openPopover(make(), { label: "Organize", body: nm.el }); nm.input.focus(); nm.input.select(); }); await p.waitForTimeout(200);
  await p.keyboard.type("Tw"); await p.keyboard.press("Escape"); await told();
  await p.evaluate(() => { kit.toast({ text: "Removed", action: { label: "Undo", onPress: () => log.push("undo") } }); }); await p.getByRole("button", { name: "Undo" }).click(); await told(); await p.keyboard.press("Escape"); await told();
  check("a name changed in place in a popover: Escape gives the old one back and saves nothing, 'Undo' in a message leaves the popover open, the next Escape closes it", name.join() === "One  1,One undo 1,One undo 0", name);
  const said = [], hear = async () => { await p.waitForTimeout(50); said.push(await p.evaluate(() => `${answers.join("/")}|${kit.floating()}`)); }, ask = async () => { await p.evaluate(() => { void kit.confirm({ title: "Leave it?", body: "x", confirm: "Leave" }).then((v) => answers.push(v)); }); await p.waitForTimeout(350); };
  await p.evaluate(() => { window.answers = []; kit.openPopover(make(), { label: "Programs", body: kit.button({ label: "Leave" }).el }); });
  await ask(); await p.keyboard.press("Escape"); await hear(); await ask(); const no = await deep(p, "footer button:first-child"); await p.mouse.click(no.x, no.y); await hear(); await p.keyboard.press("Escape"); await hear();
  check("a question over a popover: Escape and Cancel answer the question only, the next Escape closes the popover", said.join() === "false|1,false/false|1,false/false|0", said);
  r = await p.evaluate(async () => {
    const host = document.body.appendChild(document.createElement("div")), own = kit.mount(host).box, out = [];
    for (const lose of [() => document.body.prepend(host), () => host.remove()]) { const b2 = kit.button({ label: "B" }).el; let told = 0; own.append(b2); void kit.openPopover(b2, { label: "P", body: "x" }).closed.then(() => { told++; }); lose(); for (let i = 0; i < 60 && !told; i++) await wait(50); out.push([told, kit.floating(), b2.getAttribute("aria-expanded")].join()); }
    return out;
  });
  check("a redraw moved or removed a popover: it counts as closed, says so, and takes no key", r.join(" ") === "1,0,false 1,0,false", r);
  r = await p.evaluate(async () => {
    const low = make(); low.style.top = "560px"; const body = kit.h("div", null, "Loading"), f = kit.openPopover(low, { label: "Late", body }); await wait(300);
    body.append(kit.h("div", { style: "height:420px" })); await wait(200); const q = f.el.getBoundingClientRect(), fits = q.top >= 0 && q.bottom <= innerHeight; f.close();
    const b2 = kit.button({ label: "Kind" }).el, d = kit.openDialog({ title: "W", body: kit.h("div", { style: "height:3000px;padding-top:200px" }, b2) }); await wait(400);
    const m = kit.openMenu(b2, { label: "Kind", items: [{ label: "One", onPress() {} }] }), was = parseInt(m.el.style.top); await wait(200); d.body.scrollTop = 60; await wait(200); const now = parseInt(m.el.style.top); m.close(); d.close(); return { fits, moved: was - now };
  });
  check("what comes late in a popover does not push it out of the window; a menu follows its button when a window of ours scrolls", r.fits && r.moved === 60, r);
 },
 /** The parts as the extension loads them: separate files that look their imports up, the tooltip part last. */
 async split(p) {
  const all = (await split()).map((x) => [x.name, `data:text/javascript;base64,${Buffer.from(x.code).toString("base64")}`]), first = all.filter(([n]) => n === "core" || n === "ui"), rest = all.filter(([n]) => n !== "core" && n !== "ui");
  const load = (list) => p.evaluate(async (l) => { window.L ??= {}; window.$ = (f, n) => { if (!L[f]) throw new Error(`${f} is not here yet`); return L[f][n]; }; for (const [n, u] of l) L[n] = await import(u); }, list);
  await load(first);
  const at = await p.evaluate(() => { const ho = document.createElement("div"); ho.style.cssText = "position:fixed;left:200px;top:200px"; document.body.append(ho); window.R = L.ui.mount(ho); window.ib = L.ui.iconButton({ icon: "M7 7l10 10", label: "Close it" }).el; R.box.append(ib); const q = ib.getBoundingClientRect(); return [q.left + 9, q.top + 9]; });
  await p.mouse.move(...at); await p.waitForTimeout(30); const plain = await p.evaluate(() => ib.title); await p.mouse.move(5, 5);
  await load(rest); await p.mouse.move(...at); await p.waitForTimeout(650);
  const r = await p.evaluate(async () => { const t = ib.getRootNode().querySelector("[role=tooltip]"); const e = L.ui.h("div", null, "x"), w = L.ui.h("div", null, e); R.box.append(w); void L.ui.enter(e); const one = e.getAnimations().length; void L["ui/flow"].reorder(w, () => e.remove()); return { tip: t?.textContent, title: ib.title, one, two: e.getAnimations().length }; });
  check("split files: an icon button has the plain tip first, ours once that part is there", plain === "Close it" && r.tip === "Close it" && r.title === "", { plain, ...r });
  check("split files: all parts share one motion engine", r.one >= 1 && r.two >= 1 && r.two <= r.one, r); // with an engine of its own the second one would not know what is moving already
 },
 async page() {
  let r;
  const p = await open("hostile=1&theme=light");
  r = await p.evaluate(() => { const x = [...document.querySelectorAll("div")].find((d) => d.shadowRoot).shadowRoot, c = getComputedStyle(x.querySelector(".k-btn")); return [c.letterSpacing, c.textTransform, c.borderTopWidth, c.marginTop, c.opacity, c.fontFamily.includes("cursive")]; });
  check("page CSS does not reach the kit", JSON.stringify(r) === '["normal","none","0px","0px","1",false]', r);
 },
 /** Windows: a second press on the button that opened one, and two panels at the side. Breaks if the dimmed area listens at once, or a panel opens over a panel. */
 async twice(p) {
  await p.evaluate(() => { document.body.append(window.go = document.createElement("button")); go.style.cssText = "position:fixed;left:20px;top:300px;width:80px;height:40px"; window.shut = []; go.onclick = () => { window.w = kit.openDialog({ title: "W", body: "x", onClose: () => shut.push("w") }); }; });
  await p.mouse.click(60, 320); await p.mouse.click(60, 320); await p.waitForTimeout(700); const quick = await p.evaluate(() => shut.length); await p.mouse.click(60, 320); await p.waitForTimeout(300);
  check("a second press on the button that opened a window leaves it open, a later one beside it closes it", quick === 0 && (await p.evaluate(() => shut.join())) === "w", { quick, shut: await p.evaluate(() => shut) });
  await p.evaluate(() => { shut = []; for (const n of ["a", "b"]) window[n] = kit.openDialog({ title: n, at: "side", body: n, onClose: () => shut.push(n) }); }); await p.waitForTimeout(600);
  check("one panel at the side: the next one closes the one before", (await p.evaluate(() => [shut.join(), a.el.isConnected, b.el.isConnected, b.el.inert].join())) === "a,false,true,false", await p.evaluate(() => [shut, a.el.isConnected, b.el.isConnected]));
  await p.evaluate(() => { b.close(); }); await p.waitForTimeout(400);
  check("and that one closes as always", (await p.evaluate(() => [shut.join("+"), b.el.isConnected].join())) === "a+b,false", await p.evaluate(() => shut));
 },
 /** Switches, tips and messages. Breaks if a double click switches off again, a tip keeps words that were taken away, or the same message stands twice. */
 async again(p) {
  await p.evaluate(() => { const b = kit.button({ label: "Filter", pressed: false, onPress: () => { log.push(!on); b.set({ pressed: on = !on }); } }); let on = false; b.el.id = "sw"; b.el.title = "Old words"; root.box.append(b.el); });
  const sw = p.locator("#h #sw"), words = () => p.evaluate(() => [...document.querySelectorAll("div")].flatMap((d) => [...(d.shadowRoot?.querySelectorAll(".k-tip:not([inert])") ?? [])]).map((t) => t.textContent).join());
  await sw.dblclick(); await p.waitForTimeout(400); const once = await p.evaluate(() => log.join()); await sw.click(); check("a double click on a switch is one press, a later press counts", once === "true" && (await p.evaluate(() => log.join())) === "true,false", await p.evaluate(() => log));
  await p.mouse.move(500, 500); await sw.hover(); await p.waitForTimeout(700); const had = await words();
  await p.mouse.move(500, 500); await p.waitForTimeout(400); await p.evaluate(() => { root.box.querySelector("#sw").title = ""; }); await sw.hover(); await p.waitForTimeout(700); check("a tip that was taken away does not come back", had === "Old words" && await words() === "", [had, await words()]);
  await p.evaluate(() => { for (const text of ["Same words", "Same words", "Other words"]) kit.toast({ text }); }); await p.waitForTimeout(500);
  const said = await p.evaluate(() => [...document.querySelectorAll("div")].flatMap((d) => [...(d.shadowRoot?.querySelectorAll(".k-ts:not([inert])") ?? [])]).filter((t) => t.checkVisibility({ opacityProperty: true })).map((t) => t.textContent)); check("the same message stands once", said.length === 2, said);
 },
};
async function part(name) {
  try { const p = name === "page" || name === "theme" ? null : await open("view=blank"); if (p) await stage(p); await parts[name](p); } catch (e) { bad.push(`${name} crashed: ${e.stack}`); }
}
const want = process.argv.slice(2), names = Object.keys(parts).filter((k) => !want.length || want.includes(k)), t0 = Date.now();
await Promise.all(names.filter((k) => k !== "speed").map(part));
if (names.includes("speed")) await part("speed");
await b.close(); s.close();
console.log(`      ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(bad.length ? `\n${bad.length} problems:\n${bad.join("\n")}` : `\n${n}/${n} passed`);
process.exit(bad.length ? 1 : 0);
