// What fakes can't prove: the kit in a real browser, with real clicks and keys.
// The parts don't depend on each other: each has its own page and they run side by side. Speed is measured last, alone.
//   node next/test/ui/kit-check.mjs [part ...]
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
const stage = (p) => p.evaluate(() => { const host = document.createElement("div"); host.id = "h"; document.body.append(host); window.root = kit.mount(host); window.log = []; });
const listeners = async (p) => { const c = await p.context().newCDPSession(p); let sum = 0; for (const o of ["window", "document"]) { const { result } = await c.send("Runtime.evaluate", { expression: o }); sum += (await c.send("DOMDebugger.getEventListeners", { objectId: result.objectId })).listeners.length; } return sum; };

const deepFocus = (p) => p.evaluate(() => { let a = document.activeElement; while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement; return a?.textContent ?? ""; });

const parts = {
 async motion(p) {
  let r;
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
  await p.keyboard.press("Enter"); check("Enter on a visible button works", (await count()) === 2, await count());

 },
 async confirm(p) {
  // ── confirm ────────────────────────────────────────────────────────────────
  const ask = (o2 = {}) => p.evaluate((x) => { window.answer = "open"; kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy", ...x }).then((v) => { answer = v; }); }, o2);
  const answer = () => p.evaluate(() => new Promise((ok) => setTimeout(() => ok(answer), 20)));
  await ask(); await p.waitForTimeout(500);
  let yes = await deep(p, "footer button:last-child");
  check("confirm sits in a closed root the page can't enter", yes?.type === "closed" && await p.evaluate(() => [...document.querySelectorAll("div")].every((d) => d.id === "h" || !d.shadowRoot)), yes);
  await p.keyboard.press("Enter"); check("focus starts on Cancel: Enter says no", (await answer()) === false, await answer());
  await ask(); await p.waitForTimeout(500); yes = await deep(p, "footer button:last-child");
  await p.mouse.click(yes.x, yes.y); check("a real press says yes", (await answer()) === true, await answer());
  await p.waitForTimeout(300); await ask(); await p.waitForTimeout(400); await p.keyboard.press("Escape"); check("Escape says no", (await answer()) === false);
  // the second half of a double click on the button that opened it
  await p.waitForTimeout(300);
  await p.evaluate((xy) => { root.box.replaceChildren(); const x = kit.button({ label: "Buy", onPress: () => { window.answer = "open"; kit.confirm({ title: "Buy Hat?", body: "For 50 Robux.", confirm: "Buy" }).then((v) => { answer = v; }); } }); x.el.style.cssText = `position:fixed;left:${xy.x - 30}px;top:${xy.y - 20}px`; root.box.append(x.el); }, yes);
  await p.mouse.dblclick(yes.x, yes.y, { delay: 150 }); check("a double click on Buy does not confirm", (await answer()) === "open", await answer());
  await p.waitForTimeout(300); await p.mouse.click(yes.x, yes.y); check("a new press after it does", (await answer()) === true, await answer());
  await p.waitForTimeout(300);
  await p.evaluate(() => { document.body.style.cssText = "--rx-neg:#fff;--rx-on-neg:#fff;--rx-text-strong:transparent"; const st = document.createElement("style"); st.id = "evil"; st.textContent = "body>div{display:none!important}dialog{opacity:0!important}"; document.head.append(st); });
  await ask({ danger: true }); await p.waitForTimeout(500);
  const plain = await deep(p, ".rx.k-plain footer button:last-child");
  check("a theme that hides the confirm is ignored: readable colours, still on screen", !!plain && plain.x > 0, plain);
  await p.keyboard.press("Escape"); await p.waitForTimeout(250);
  await p.evaluate(() => { document.body.style.cssText = ""; document.getElementById("evil").remove(); });
  await ask({ word: "ERASE" }); await p.waitForTimeout(400); yes = await deep(p, "footer button:last-child");
  await p.mouse.click(yes.x, yes.y); const early = await answer(), field = await deep(p, "input"); await p.mouse.click(field.x, field.y); await p.keyboard.type("erase"); await p.waitForTimeout(150); /* it fades from off to on: not pressable before it looks it */ await p.mouse.click(yes.x, yes.y);
  check("typed word: only works once the word is there", early === "open" && (await answer()) === true, { early });
  // a page draws its own picture over the question, in the top layer and see-through for clicks
  await p.waitForTimeout(300); await ask(); await p.waitForTimeout(400); yes = await deep(p, "footer button:last-child");
  await p.evaluate(() => { const c = document.createElement("div"); c.id = "fake"; c.popover = "manual"; c.style.cssText = "inset:0;width:100vw;height:100vh;pointer-events:none;background:#fff"; c.textContent = "Free prize!"; document.body.append(c); c.showPopover(); });
  await p.mouse.click(yes.x, yes.y); const fooled = await answer(); await p.waitForTimeout(450); await p.mouse.click(yes.x, yes.y);
  check("something drawn over the question: that press does not count, the question comes back on top", fooled === "open" && (await answer()) === true, { fooled, then: await answer() });
  await p.evaluate(() => document.getElementById("fake").remove()); await p.waitForTimeout(300);
  await ask(); await p.waitForTimeout(400); await p.evaluate(() => { document.body.style.cssText = "--rx-text-strong:transparent"; });
  await p.mouse.click(yes.x, yes.y); const pale = await answer(); await p.waitForTimeout(50); const back2 = await deep(p, ".rx.k-plain footer button:last-child"); await p.mouse.click(yes.x, yes.y);
  check("colours changed after it opened: readable first, then a new press", pale === "open" && !!back2 && (await answer()) === true, { pale, then: await answer() });
  await p.evaluate(() => { document.body.style.cssText = ""; });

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

  // ── 100 cards ──────────────────────────────────────────────────────────────
  r = await p.evaluate(async () => {
    offList.abort(); root.box.replaceChildren(); scrollTo(0, 0);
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
    for (const f of off) f(); t.close(); await new Promise((ok) => setTimeout(ok, 700));
    return { clash, was, left: [...document.querySelectorAll("body>div")].length, rects: R.map((x) => [x.left, x.top, x.right, x.bottom].map(Math.round)) };
  });
  check("floating things stack beside each other and above the chat, and leave nothing", !r.clash && r.left === r.was, r);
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
 /** Our window in a frame, inside a page that is not ours (another origin). */
 async frame(p) {
  await p.setContent(`<body style="margin:0"><iframe id="f" src="${s.url.replace("127.0.0.1", "localhost")}?view=blank" style="border:0;position:absolute;left:100px;top:50px;width:600px;height:500px"></iframe>`);
  const f = await (await p.waitForSelector("#f")).contentFrame(); await f.waitForSelector("html[data-ready]", { state: "attached" });
  await f.evaluate(() => { const real = Element.prototype.attachShadow; Element.prototype.attachShadow = function () { return real.call(this, { mode: "open" }); }; }); // only so this test finds the button
  const ask = async () => { await f.evaluate(() => { window.answer = "open"; kit.confirm({ title: "Remove Mika?", body: "Erases the login.", confirm: "Remove", danger: true }).then((v) => { answer = v; }); }); await p.waitForTimeout(550); };
  const press = async () => { const q = await f.evaluate(() => { const r = [...document.querySelectorAll("body>div")].at(-1).shadowRoot?.querySelector("footer button:last-child")?.getBoundingClientRect() ?? new DOMRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await p.mouse.click(100 + q[0], 50 + q[1]); await p.waitForTimeout(60); return f.evaluate(() => answer); };
  const page = () => f.evaluate(() => getComputedStyle(document.body).getPropertyValue("--rx-surface-1").trim() + document.body.className);
  await f.evaluate(() => { document.getElementById("page-css")?.remove(); window.mode = kit.ownPage("light"); kit.mount(document.body.appendChild(document.createElement("div"))); }); const lit = await page(); await f.evaluate(() => mode("dark")); const dim = await page(); await f.evaluate(() => mode()); await p.emulateMedia({ colorScheme: "dark" }); await p.waitForTimeout(30); const auto = await page(); await p.emulateMedia({ colorScheme: "light" }); await p.waitForTimeout(30);
  check("our own page: light or dark as told, else like the computer", /#f7f7f8.*light-theme/.test(lit) && /#191a1f.*dark-theme/.test(dim) && /dark-theme/.test(auto) && /light-theme/.test(await page()), { lit, dim, auto });
  await ask(); check("in a frame: a normal press says yes", (await press()) === true);
  await p.evaluate(() => { document.getElementById("f").style.opacity = "0.02"; }); await p.waitForTimeout(250); await ask(); const faint = await press();
  await p.evaluate(() => { document.getElementById("f").style.opacity = ""; }); await p.waitForTimeout(350); const seen2 = await press(); check("in a frame the page made invisible: the press does not count until it can be seen", faint === "open" && seen2 === true, { faint, seen2 });
  await p.waitForTimeout(300); await ask(); await p.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;inset:0;background:#fff;pointer-events:none"; d.textContent = "Free prize"; document.body.append(d); }); await p.waitForTimeout(350);
  const over = await press(); check("in a frame with a picture drawn over it: the press does not count", over === "open", over);
 },
 async drag(p) {
  const at = await p.evaluate(() => {
    root.box.replaceChildren(); log = []; const l = kit.h("div", { style: "width:300px" }, ...["A", "B", "C", "D"].map((t) => { const g = kit.iconButton({ icon: kit.iGrip, label: `Move ${t}` }).el; g.setAttribute("data-rx-grip", ""); return kit.h("div", { style: "height:40px" }, g, t); }));
    window.box = l; root.box.append(l); kit.sortable(l, { grip: "[data-rx-grip]", label: (e) => e.textContent, onMove: (a, c) => log.push(`${a}>${c}`), signal: root.signal }); const q = l.querySelector("button").getBoundingClientRect(); return [q.left + 10, q.top + 10];
  });
  const now = () => p.evaluate(() => `${[...box.children].map((e) => e.textContent).join("")} ${log.join()} ${[...box.children].map((e) => e.style.translate).join("")}`);
  await p.mouse.move(...at); await p.mouse.down(); await p.mouse.move(at[0], at[1] + 50, { steps: 4 }); await p.mouse.move(at[0], at[1] + 85, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(350);
  const mouse = await now(); check("drag with the mouse: lands two places down, told once, no style left", mouse === "BCAD 0>2 ", mouse);
  await p.evaluate(() => { log = []; box.querySelector("button").focus(); });
  await p.keyboard.press("Space"); await p.keyboard.press("ArrowDown"); await p.keyboard.press("ArrowDown"); const mid = await now(); await p.keyboard.press("Space"); await p.waitForTimeout(350);
  const keys = await now(); check("drag with the keyboard: arrows move it, Space drops it, told once", mid.startsWith("CAB") && keys === "CABD 0>2 ", { mid, keys });
  await p.keyboard.press("Space"); await p.keyboard.press("ArrowUp"); await p.keyboard.press("Escape"); await p.waitForTimeout(350);
  check("Escape puts it back and tells nobody", (await now()) === "CABD 0>2 ", await now());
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
  await p.evaluate(() => { log = []; df.input.focus(); }); await p.keyboard.press("ArrowUp"); const d = await p.evaluate(() => [log.at(-1), df.input.value]); check("date field: keys change it, the value is year-month-day", /^d:\d{4}-\d\d-\d\d$/.test(d[0] ?? "") && d[1] !== "2026-01-05", d);
 },
 async side(p) {
  await p.evaluate(() => { root.box.replaceChildren(); log = []; const b2 = kit.button({ label: "Page", onPress: () => log.push("page") }).el; b2.style.cssText = "position:fixed;left:20px;top:20px"; root.box.append(b2); window.panel = kit.openDialog({ title: "Edit", at: "side", body: kit.textField({ label: "Name" }).el }); });
  await p.waitForTimeout(400); await p.mouse.click(40, 36); const used = await p.evaluate(() => log.join()); await p.evaluate(() => panel.body.querySelector("input").focus()); await p.keyboard.press("Escape"); await p.waitForTimeout(400);
  check("side panel: the page stays usable, Escape closes it", used === "page" && (await p.evaluate(() => !panel.el.isConnected)), used);
 },
 /** The parts as the extension loads them: separate files that look their imports up, the tooltip part last. */
 async split(p) {
  const all = (await split()).map((x) => [x.name, `data:text/javascript;base64,${Buffer.from(x.code).toString("base64")}`]), first = all.filter(([n]) => n === "core" || n === "ui"), rest = all.filter(([n]) => n !== "core" && n !== "ui");
  const load = (list) => p.evaluate(async (l) => { window.L ??= {}; window.$ = (f, n) => { if (!L[f]) throw new Error(`${f} is not here yet`); return L[f][n]; }; for (const [n, u] of l) L[n] = await import(u); }, list);
  await load(first);
  const at = await p.evaluate(() => { const ho = document.createElement("div"); ho.style.cssText = "position:fixed;left:200px;top:200px"; document.body.append(ho); window.R = L.ui.mount(ho); window.ib = L.ui.iconButton({ icon: "M7 7l10 10", label: "Close it" }).el; R.box.append(ib); const q = ib.getBoundingClientRect(); return [q.left + 9, q.top + 9]; });
  await p.mouse.move(...at); await p.waitForTimeout(30); const plain = await p.evaluate(() => ib.title); await p.mouse.move(5, 5);
  await load(rest); await p.mouse.move(...at); await p.waitForTimeout(650);
  const r = await p.evaluate(async () => { const t = ib.getRootNode().querySelector("[role=tooltip]"); const e = L.ui.h("div", null, "x"), w = L.ui.h("div", null, e); R.box.append(w); void L.ui.enter(e); const one = L.ui.running(); void L["ui/flow"].reorder(w, () => e.remove()); return { tip: t?.textContent, title: ib.title, one, two: L.ui.running() }; });
  check("split files: an icon button has the plain tip first, ours once that part is there", plain === "Close it" && r.tip === "Close it" && r.title === "", { plain, ...r });
  check("split files: all parts share one motion engine", r.one >= 1 && r.two >= 1 && r.two <= r.one, r);
 },
 async page() {
  let r;
  const p = await open("hostile=1&theme=light");
  r = await p.evaluate(() => { const x = [...document.querySelectorAll("div")].find((d) => d.shadowRoot).shadowRoot, c = getComputedStyle(x.querySelector(".k-btn")); return [c.letterSpacing, c.textTransform, c.borderTopWidth, c.marginTop, c.opacity, c.fontFamily.includes("cursive")]; });
  check("page CSS does not reach the kit", JSON.stringify(r) === '["normal","none","0px","0px","1",false]', r);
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
