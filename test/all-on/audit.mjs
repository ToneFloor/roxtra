/** Runs in the page: puts `rxAll` there. Roblox's own elements carry `data-native` (pages.mjs writes it into the markup), so everything without it is ours. */
export function audit() {
  const up = (e) => e.assignedSlot ?? e.parentElement ?? e.getRootNode().host ?? null;
  const all = (root = document.body) => { const out = []; const go = (r) => { for (const e of r.children) { if (e.matches("script,style,link,template,noscript")) continue; out.push(e); if (e.shadowRoot) go(e.shadowRoot); go(e); } }; go(root); return out; };
  // what the stand-in pages' own scripts draw later (a menu, a dialog, a list) has no mark
  const DRAWN = "#menu,.foundation-web-dialog-content,.add-to-cart-btn-container,.catalog-results,ul.avatar-cards,.trades-react", OURS = "[class^='rx'],[class*=' rx-'],[id^='rx-'],[id^='roxtra'],[data-rx],[data-rx-slot],[data-rx-row]";
  const isNative = (e) => e.getRootNode() === document && (e.hasAttribute("data-native") || !!e.closest(DRAWN) && !e.closest(OURS));
  /** Roblox's own dialog or menu that lies over the page, with all that stands in it. */
  const dialog = (e) => { for (let x = e; x; x = up(x)) if (x.matches("#menu,.foundation-web-dialog-content")) return x; return null; };
  const inside = (a, b) => { for (let x = a; x; x = up(x)) if (x === b) return true; return false; };
  const words = (e) => (e.getAttribute("aria-label") ?? "") || [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join(" ").trim() || (e.textContent ?? "").trim();
  const say = (e) => { let at = e; while (at && !at.id && !/(^|\s)rx-/.test(at.getAttribute("class") ?? "") && up(at)) at = up(at); const own = e.id ? `#${e.id}` : `${e.localName}${typeof e.className === "string" && e.className ? `.${e.className.trim().split(/\s+/)[0]}` : ""}`; return `${at && at !== e ? `${at.id ? `#${at.id}` : `.${[...at.classList].find((c) => c.startsWith("rx-")) ?? at.localName}`} ` : ""}${own} "${words(e).replace(/\s+/g, " ").slice(0, 32)}"`; };

  /** What a person sees of it: its box, cut by every box around it that cuts. null: nothing. */
  const styles = new Map(), css = (e) => { let s = styles.get(e); if (!s) styles.set(e, s = getComputedStyle(e)); return s; };
  const seen = (e, box = e.getBoundingClientRect()) => {
    let { left, top, right, bottom } = box, layer = "";
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return null;
    let free = css(e).position === "fixed"; if (free) layer = "fixed";
    for (let x = up(e); x && x !== document.documentElement; x = up(x)) {
      const s = css(x);
      if (x === document.body) break;
      if (!free && (s.overflowX !== "visible" || s.overflowY !== "visible")) { const r = x.getBoundingClientRect(); left = Math.max(left, r.left); top = Math.max(top, r.top); right = Math.min(right, r.right); bottom = Math.min(bottom, r.bottom); }
      if (s.position === "fixed" || s.position === "sticky") { free = true; layer = "fixed"; }
      if (s.position === "fixed") break;
    }
    return right - left > 1 && bottom - top > 1 ? { left, top, right, bottom, layer } : null;
  };
  const cut = (a, b) => { const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); return w > 0 && h > 0 ? [w, h] : null; };
  const area = (r) => (r.right - r.left) * (r.bottom - r.top);
  const CONTROL = "button,a[href],input:not([type=hidden]),select,textarea,[role=button],[role=switch],[role=tab],[role=checkbox],[role=menuitem]";
  const deepAt = (x, y) => { let e = document.elementFromPoint(x, y); while (e?.shadowRoot) { const n = e.shadowRoot.elementFromPoint(x, y); if (!n || n === e) break; e = n; } return e; };
  /** Its share that is under something else, on a grid of 5 by 3 points; `by`: what lies there. */
  const covered = (e) => {
    const r = seen(e); if (!r) return null;
    let hid = 0, n = 0, mid = null; const by = new Map();
    for (const fx of [0.1, 0.3, 0.5, 0.7, 0.9]) for (const fy of [0.2, 0.5, 0.8]) {
      const x = r.left + (r.right - r.left) * fx, y = r.top + (r.bottom - r.top) * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const hit = deepAt(x, y); n++;
      if (hit && (inside(hit, e) || inside(e, hit))) continue;
      hid++; if (hit) by.set(hit, (by.get(hit) ?? 0) + 1); if (fx === 0.5 && fy === 0.5) mid = hit ?? true;
    }
    return { share: n ? hid / n : 0, mid, by: [...by].sort((a, b) => b[1] - a[1])[0]?.[0] };
  };

  const place = (e) => { let top = e; for (let x = e; x && !(x.getRootNode() === document && isNative(x)); x = up(x)) top = x; return top; };
  /** What stood there before something was opened. A card, menu or tip that opened since may lie over the page (not over another one). */
  let stood = null;
  const floats = (e) => { for (let x = e; x; x = up(x)) if (x.matches("dialog,[popover]") || x.getRootNode() === document && !isNative(x) && /fixed|absolute/.test(css(x).position) && (up(x) === document.body || up(x) === document.documentElement || !up(x))) return true; return false; };
  const look = () => {
    styles.clear(); scrollTo(0, 0);
    const opened = (e) => !!stood && !isNative(e) && floats(e) && !stood.has(place(e));
    const faults = new Set(), every = all(), mine = [], theirs = [];
    for (const e of every) (isNative(e) ? theirs : mine).push(e);
    const own = new Set(mine);
    // the smallest things that mean something: a control, or an element with text of its own
    const leaf = (list) => list.flatMap((e) => {
      const control = e.matches(CONTROL), text = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
      if (!control && !text || e.closest("[data-rx-leaving],[inert]") || e.matches(".n[aria-hidden]") /* the number on its own button */ || css(e).clipPath !== "none" || /rect\(/.test(css(e).clip)) return [];
      let box;
      if (!control) { const range = document.createRange(); range.selectNodeContents(e); box = range.getBoundingClientRect(); // words that end in "…" are longer than what shows of them
        if (css(e).overflowX !== "visible") { const o = e.getBoundingClientRect(); box = { left: Math.max(box.left, o.left), top: Math.max(box.top, o.top), right: Math.min(box.right, o.right), bottom: Math.min(box.bottom, o.bottom) }; } }
      const r = seen(e, box); return r && area(r) > 12 ? [{ e, r, control }] : [];
    });
    const ours = leaf(mine), roblox = leaf(theirs);

    const ARROW = /^(scroll (left|right)|back|more friends)$/i, big = (x) => x.control && area(x.r) > 12_000;
    // over each other: ours on ours, ours on Roblox's words and controls
    const over = (a, b, what) => {
      if (a.r.layer !== b.r.layer) return;
      const c = cut(a.r, b.r); if (!c || c[0] < 3 || c[1] < 3) return;
      if (inside(a.e, b.e) || inside(b.e, a.e) || opened(a.e) !== opened(b.e) || dialog(a.e) !== dialog(b.e)) return;
      if ([a, b].some((x) => own.has(x.e) && x.control && ARROW.test(words(x.e)))) return; // a row's arrow lies on its first and last tile, as Roblox's do
      faults.add(`${what}: ${say(a.e)} on ${say(b.e)} by ${Math.round(c[0])}x${Math.round(c[1])}`);
    };
    for (let i = 0; i < ours.length; i++) {
      const a = ours[i];
      for (let j = i + 1; j < ours.length; j++) { const b = ours[j]; if (!big(a) && !big(b) && a.r.bottom > b.r.top && b.r.bottom > a.r.top) over(a, b, "ours on ours"); }
      // a big link of Roblox's (a whole card) may hold buttons of ours: its words and small controls may not
      for (const b of roblox) if (a.r.bottom > b.r.top && b.r.bottom > a.r.top && !big(b)) over(a, b, "on Roblox's");
    }
    // outside the window
    for (const { e, r } of ours) if (r.right > innerWidth + 1 || r.left < -1 || r.top + scrollY < -1) faults.add(`outside the window: ${say(e)} at ${Math.round(r.left)}..${Math.round(r.right)}`);
    // a part of the kit drawn where its sheet does not reach: the plain copy for screen readers shows too
    for (const { e } of ours) if (e.matches(".sr") && css(e).position !== "absolute") faults.add(`shown twice, the kit's sheet is missing: ${say(e)}`);
    // Roblox's bar floats: what does not fit drops onto the page
    const bar = document.querySelector("#header").getBoundingClientRect().bottom;
    for (const { e, r } of [...ours, ...roblox]) if (e.closest("#header") && r.bottom > bar + 2) faults.add(`dropped out of the top bar: ${say(e)}`);
    // the same words twice, near each other, from two places of ours (rows of one list are one place)
    /** Two rows of Roblox's own list, each with its part of ours. */
    const row = (a, b) => { const at = (e) => { const x = up(e); return x && `${x.localName}.${typeof x.className === "string" ? x.className : ""}`; }; return up(a) !== up(b) && at(a) === at(b) && a.className === b.className; };
    const texts = ours.map((o) => ({ ...o, text: words(o.e).replace(/\s+/g, " ").toLowerCase(), top: place(o.e) })).filter((o) => o.text.length > 2);
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i], b = texts[j];
      if (a.text === b.text && a.top !== b.top && !row(a.top, b.top) && !inside(a.e, b.e) && !inside(b.e, a.e) && Math.abs(a.r.left - b.r.left) < 260 && Math.abs(a.r.top - b.r.top) < 60 && a.r.layer === b.r.layer) faults.add(`twice: ${say(a.e)} and ${say(b.e)}`);
    }
    const titles = new Map(roblox.filter(({ e }) => !e.closest("nav,#header")).map(({ e }) => [words(e).toLowerCase(), e]));
    for (const { e, text } of texts) if (text.length > 7 && e.textContent.trim() && titles.has(text) && !inside(e, titles.get(text))) faults.add(`Roblox says it already: ${say(e)}`);
    const boxes = [...ours, ...roblox].filter(({ e }) => e.matches("input") && /search/i.test(`${e.type} ${e.placeholder} ${e.getAttribute("aria-label")} ${e.id}`)), known = new Set();
    for (const a of boxes) for (const b of boxes) if (a !== b && own.has(a.e) && !known.has(b) && a.r.layer === b.r.layer && Math.abs(a.r.top - b.r.top) < 130 && Math.abs(a.r.left - b.r.left) < 400) { known.add(a); faults.add(`two search boxes: ${say(a.e)} and ${say(b.e)}`); }
    const states = ours.filter(({ e }) => e.closest("[role=status],[role=alert]"));
    for (const a of states) for (const b of states) if (texts.length && place(a.e) !== place(b.e) && a.e.compareDocumentPosition(b.e) & 4 && a.e.closest("[role=status],[role=alert]") !== b.e.closest("[role=status],[role=alert]") && Math.abs(a.r.top - b.r.top) < 48 && cut({ ...a.r, top: 0, bottom: 1 }, { ...b.r, top: 0, bottom: 1 })) faults.add(`two status lines: ${say(a.e)} and ${say(b.e)}`);

    // a press in the middle of each button of ours reaches it, and Roblox's own controls can still be pressed
    const at = scrollY, down = new Set(all(document.body).filter((e) => e.scrollTop));
    for (const { e, control } of ours) if (control && !css(e).pointerEvents.includes("none")) {
      e.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      const c = covered(e); if (c?.mid && (c.mid === true || dialog(c.mid) === dialog(e)) && !(c.mid !== true && opened(c.mid) && !opened(e))) faults.add(`can't be pressed: ${say(e)} under ${c.mid === true ? "nothing" : say(c.mid)}`);
    }
    for (const { e, control } of roblox) if (control) {
      e.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
      const c = covered(e); if (c && c.share > 0.4 && c.by && own.has(c.by) && !opened(c.by) && dialog(c.by) === dialog(e)) faults.add(`Roblox's is covered: ${say(e)} ${Math.round(c.share * 100)}% under ${say(c.by)}`);
    }
    scrollTo(0, at); for (const e of all(document.body)) if (e.scrollTop && !down.has(e)) e.scrollTop = 0; // lists that scroll by themselves too
    stood ??= new Set(mine.map(place));
    const wide = ours.filter(({ r }) => r.right > innerWidth + 1).map(({ e }) => say(e)).slice(0, 3).join(", ") || mine.filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && seen(e)).map(say).slice(0, 3).join(", ") || "not one of our elements";
    return { ours: ours.length, faults: [...faults], sideways: sideways(), wide };
  };
  const sideways = () => { const s = document.scrollingElement; return s.scrollWidth - s.clientWidth; };
  /** One spelling for inline styles. "position:relative" stays where a row of ours faded out (ui/motion/layout.ts): it moves nothing. */
  const tidy = (css) => css.split(";").map((x) => x.replace(/\s*:\s*/, ":").trim()).filter((x) => x && x !== "position:relative").sort().join(";");
  /** Style sheets of ours may stay when no rule of theirs reaches anything of Roblox's. */
  const reaches = (e) => { const hits = []; const go = (rules) => { for (const r of rules ?? []) { if (r.cssRules?.length) go(r.cssRules); if (!r.selectorText || [...r.style].every((p) => p.startsWith("--"))) continue; let at = null; try { at = document.querySelector(r.selectorText.replace(/::[\w-]+(\([^)]*\))?/g, "")); } catch { /* a selector this cannot ask */ } if (at && isNative(at)) hits.push(r.selectorText); } }; go(e.sheet?.cssRules); return hits; };
  /** Roblox's elements, with their attributes and words; ours are left out. */
  const picture = () => {
    const out = [];
    for (const e of document.querySelectorAll("[data-native]")) out.push([e, [...e.attributes].filter((a) => a.name !== "class" || a.value.trim()).filter((a) => !(a.name === "style" && !tidy(a.value) || a.name === "title" && !a.value)).map((a) => `${a.name}=${a.name === "class" ? [...e.classList].filter((c) => !/^(dark|light)-theme$/.test(c)).sort().join(" ") : a.name === "style" ? tidy(a.value) : a.value}`).sort().join("|"), [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data).join("").replace(/\s+/g, " ").trim()]);
    return out;
  };
  const tag = (e) => `${e.localName}${e.id ? `#${e.id}` : ""}${typeof e.className === "string" && e.className ? `.${e.className.trim().split(/\s+/)[0]}` : ""}`;
  const extra = () => [...all(document.body), ...document.head.querySelectorAll("*"), ...document.documentElement.children].filter((e) => !isNative(e)).flatMap((e) => (e.localName === "style" ? reaches(e).map((s) => `style on Roblox's ${s.slice(0, 80)}`) : [tag(e)]));
  const native_ = () => ({ rows: picture().map(([e, a, t]) => [tag(e), a, t]), extra: extra() });
  /** What differs from the page as it was with everything off. */
  const left = (was) => {
    const now = native_(), out = [], rest = [...was.extra];
    for (const x of now.extra) { const i = rest.indexOf(x); if (i >= 0) rest.splice(i, 1); else out.push(`element ${x}`); }
    if (now.rows.length !== was.rows.length) { const more = now.rows.map((r) => r[0]); for (const [t] of was.rows) { const i = more.indexOf(t); if (i >= 0) more.splice(i, 1); } out.push(`Roblox's elements: ${was.rows.length} before, ${now.rows.length} now: ${more.slice(0, 5).join(", ")}`); }
    else now.rows.forEach(([name, a, t], i) => { const [, b, u] = was.rows[i]; if (a !== b) out.push(`${name}: ${a.split("|").filter((x) => !b.split("|").includes(x)).join(" ") || "lost"} (was ${b.split("|").filter((x) => !a.split("|").includes(x)).join(" ") || "not there"})`.slice(0, 260)); if (t !== u) out.push(`${name}: words "${t.slice(0, 60)}" were "${u.slice(0, 60)}"`); });
    return [...new Set(out)].slice(0, 25);
  };
  /** Until nothing was added or removed for `ms`, 6 s at most: then what moves is meant to. */
  const quiet = (ms) => new Promise((done) => {
    const seenRoots = new Set(), end = setTimeout(stop, 6000); let timer = setTimeout(stop, ms);
    const o = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(stop, ms); watch(); });
    const watch = () => { for (const r of [document, ...all().map((e) => e.shadowRoot).filter(Boolean)]) if (!seenRoots.has(r)) { seenRoots.add(r); o.observe(r, { childList: true, subtree: true }); } };
    function stop() { o.disconnect(); clearTimeout(end); clearTimeout(timer); done(); }
    watch();
  });
  globalThis.rxAll = { look, native: native_, left, quiet, sideways };
}
