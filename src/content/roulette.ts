// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-207.js:3790-4120 (roulette dice, banner "Discovery Roulette / Jump into a random game from a chart." + "Open roulette", modal: chart select, Top N select, stage, Spin / Spin again, Play), 2374-2381 + 4285-4300 (Simple Mode hides the top of the page), src/main-1.js:112464-112480 (settings)
// Discovery Roulette banner and Simple Charts mode on /charts and /discover (content/roulette-ui.js, imported by pages/discover.ts while
// discover.roulette or discover.simple is on). The banner sits in the page flow under Roblox's Charts filters (nothing floats, nothing
// covers the chat). Nothing is requested until "Open roulette" is clicked: then Roblox's own chart list (explore-api get-sorts, the
// same call /charts makes, max 10 pages) is read once for the visit. "Open game" goes to the game page; nothing is launched or joined.
// RoGold differences: no playability multiget (the chart only lists playable games), no RoGold modal kit, the game opens in this tab.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { closeAnimated, h, injectStyle, waitFor } from "../shared/dom";
import { rbx, thumb } from "../shared/api";
import { icon } from "../shared/icons";
import { MAX_PAGES, SPIN_MS, likePct, mergeSorts, parseSorts, pick, sortsUrl, topChoices, type RouletteGame, type RouletteSort } from "../shared/roulette";

// Live 2026-12-19, logged out: #game-carousel-web-app > .games-page-container > .section > .games-list-header (h1 "Charts") + div >
// .filters-container (device / location pills) + .games-list-container per sort. Logged in the header exists too (live-selectors.md).
const HEADER = ".games-page-container .games-list-header";
const FILTERS = ".games-page-container .filters-container";

const CSS = `
#rx-roul-banner{display:flex;align-items:center;gap:12px;margin:8px 0 16px;padding:12px 16px;border:1px solid var(--rx-line);border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);font:14px/1.35 var(--rx-font);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#rx-roul-banner .rx-roul-txt{display:flex;flex-direction:column;min-width:0;flex:1}
#rx-roul-banner .rx-roul-t{font-size:18px;font-weight:700;color:var(--rx-text-strong)}
#rx-roul-banner .rx-roul-s{color:var(--rx-text-muted)}
#rx-roul-banner.rx-roul-compact{display:inline-flex;margin:4px 0 12px;padding:0;border:0;background:none}
#rx-roul-banner.rx-roul-compact .rx-roul-txt,#rx-roul-banner.rx-roul-compact>.rx-roul-dice{display:none}
.rx-roul-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 14px;margin:0;border:1px solid var(--rx-line-strong);border-radius:var(--rx-pill);background:none;color:var(--rx-text-strong);font:700 14px/1 var(--rx-font);white-space:nowrap;cursor:pointer}
.rx-roul-btn:hover{background:var(--rx-hover)}.rx-roul-btn:active{background:var(--rx-press)}
.rx-roul-btn:disabled{opacity:.5;cursor:default;background:none}
.rx-roul-btn.rx-roul-go{border-color:transparent;background:var(--rx-primary);color:var(--rx-on-primary)}
.rx-roul-btn.rx-roul-go:hover{filter:brightness(1.08);background:var(--rx-primary)}
.rx-roul-btn.rx-roul-go:disabled{background:var(--rx-primary);filter:none}
.rx-roul-dice{position:relative;flex:none;width:44px;height:44px;border-radius:10px;background:var(--rx-surface-3);color:var(--rx-text-strong);box-shadow:inset 0 0 0 1px var(--rx-line)}
.rx-roul-dice.rx-big{width:88px;height:88px;border-radius:18px}
.rx-roul-dice i{position:absolute;width:18%;height:18%;border-radius:50%;background:currentColor}
.rx-roul-dice i:nth-child(1){left:20%;top:20%}.rx-roul-dice i:nth-child(2){left:41%;top:41%}.rx-roul-dice i:nth-child(3){left:62%;top:62%}
.rx-roul-dice.rx-rolling{animation:rx-roul-roll var(--rx-dur-3) linear 5}
@keyframes rx-roul-roll{0%{transform:rotate(0) scale(1)}50%{transform:rotate(180deg) scale(.9)}100%{transform:rotate(360deg) scale(1)}}
@media (prefers-reduced-motion:reduce){.rx-roul-dice.rx-rolling{animation:none}}
#rx-roul-bg{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;background:var(--rx-scrim);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
#rx-roul-bg *{box-sizing:border-box}
#rx-roul{width:min(480px,calc(100% - 24px));max-height:86vh;overflow:auto;padding:20px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:14px/1.4 var(--rx-font);animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both}
#rx-roul .rx-roul-head{display:flex;align-items:center;gap:8px;margin:0 0 14px}
#rx-roul h2{flex:1;margin:0;font-size:18px;font-weight:700;color:var(--rx-text-strong)}
#rx-roul .rx-roul-x{display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;margin:0;padding:0;border:0;border-radius:50%;background:none;color:var(--rx-text-muted);cursor:pointer}
#rx-roul .rx-roul-x:hover{background:var(--rx-hover);color:var(--rx-text-strong)}
#rx-roul .rx-roul-ctl{display:flex;gap:8px;flex-wrap:wrap}
#rx-roul select{flex:1 1 140px;min-width:0;height:36px;padding:0 10px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-surface-0);color:var(--rx-text-strong);font:600 14px var(--rx-font)}
#rx-roul .rx-roul-stage{display:flex;align-items:center;justify-content:center;min-height:212px;margin:14px 0;padding:12px;border-radius:var(--rx-r3);background:var(--rx-surface-2);text-align:center}
#rx-roul .rx-roul-res{display:flex;flex-direction:column;align-items:center;gap:8px;animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both}
#rx-roul .rx-roul-res img,#rx-roul .rx-roul-res .rx-roul-ph{width:150px;height:150px;border-radius:var(--rx-r3);background:var(--rx-surface-3);object-fit:cover}
#rx-roul .rx-roul-name{max-width:100%;font-size:16px;font-weight:700;color:var(--rx-text-strong);text-decoration:none;overflow-wrap:anywhere}
#rx-roul .rx-roul-name:hover{text-decoration:underline}
#rx-roul .rx-roul-meta{color:var(--rx-text-muted);font-size:13px}
#rx-roul .rx-roul-msg{color:var(--rx-text-muted)}
#rx-roul .rx-roul-act{display:flex;justify-content:flex-end;gap:8px}
`;

const dice = (big = false) => h("div", { class: `rx-roul-dice${big ? " rx-big" : ""}`, "aria-hidden": "true" }, h("i"), h("i"), h("i"));
const fmt = (n: number) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K" : String(n));

// ── chart list: read once per visit ──────────────────────────────────────
let sortsP: Promise<RouletteSort[]> | null = null;
function loadSorts(): Promise<RouletteSort[]> {
  sortsP ??= (async () => {
    const sid = crypto.randomUUID();
    let all: RouletteSort[] = [], token = "";
    for (let n = 0; n < MAX_PAGES; n++) {
      const page = await rbx<{ nextSortsPageToken?: string }>(sortsUrl(sid, location.search, token), { ttl: 0 });
      all = mergeSorts(all, parseSorts(page));
      token = typeof page?.nextSortsPageToken === "string" ? page.nextSortsPageToken : "";
      if (!token) break;
    }
    return all;
  })().catch((e) => { sortsP = null; throw e; });
  return sortsP;
}

// ── the dialog ───────────────────────────────────────────────────────────
function openRoulette(): void {
  if (document.getElementById("rx-roul-bg")) return;
  const prev = document.activeElement as HTMLElement | null;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let sorts: RouletteSort[] = [], cur: RouletteSort | undefined, top = 0, result: RouletteGame | null = null, rolling = false, timer = 0;

  const chartSel = h("select", { "aria-label": "Chart", disabled: true }) as HTMLSelectElement;
  const topSel = h("select", { "aria-label": "How far down the chart", disabled: true }) as HTMLSelectElement;
  const stage = h("div", { class: "rx-roul-stage", "aria-live": "polite" });
  const spinBtn = h("button", { type: "button", class: "rx-roul-btn", disabled: true }, "Spin") as HTMLButtonElement;
  const goBtn = h("button", { type: "button", class: "rx-roul-btn rx-roul-go", disabled: true }, "Open game") as HTMLButtonElement;
  const close = h("button", { type: "button", class: "rx-roul-x", "aria-label": "Close", title: "Close" }, icon("close", 18));
  const box = h("div", { id: "rx-roul", role: "dialog", "aria-modal": "true", "aria-labelledby": "rx-roul-title" },
    h("div", { class: "rx-roul-head" }, h("h2", { id: "rx-roul-title" }, "Discovery Roulette"), close),
    h("div", { class: "rx-roul-ctl" }, chartSel, topSel), stage, h("div", { class: "rx-roul-act" }, spinBtn, goBtn));
  const bg = h("div", { id: "rx-roul-bg" }, box);

  const idle = (msg?: string) => { stage.replaceChildren(msg ? h("div", { class: "rx-roul-msg" }, msg) : dice(true)); };
  const fillTop = () => {
    const choices = topChoices(cur?.games.length ?? 0);
    topSel.replaceChildren(...choices.map((n) => h("option", { value: String(n) }, n === choices[choices.length - 1] && n !== 10 ? `All ${n}` : `Top ${n}`)));
    top = choices.includes(top) ? top : choices[Math.min(1, choices.length - 1)] ?? 0; // Top 25 by default when the chart is longer
    topSel.value = String(top);
  };
  const reset = () => { clearTimeout(timer); rolling = false; result = null; spinBtn.textContent = "Spin"; goBtn.disabled = true; spinBtn.disabled = !cur; idle(); };
  const show = (g: RouletteGame) => {
    const img = h("div", { class: "rx-roul-ph" });
    const link = h("a", { class: "rx-roul-name", href: `/games/${g.rootPlaceId}` }, g.name);
    const pct = likePct(g);
    const meta = [g.playerCount !== undefined ? `${fmt(g.playerCount)} playing` : "", pct !== null ? `${pct}% liked` : ""].filter(Boolean).join(" · ");
    stage.replaceChildren(h("div", { class: "rx-roul-res" }, img, link, meta ? h("div", { class: "rx-roul-meta" }, meta) : null));
    void thumb("games/icons", g.universeId).then((url) => { if (url && img.isConnected) img.replaceWith(h("img", { src: url, alt: "" })); });
  };
  const spin = () => {
    if (rolling || !cur) return;
    const g = pick(cur, top, Math.random, result?.universeId);
    if (!g) return;
    rolling = true; result = null; goBtn.disabled = true; spinBtn.disabled = true;
    const d = dice(true); d.classList.add("rx-rolling"); stage.replaceChildren(d);
    timer = window.setTimeout(() => { rolling = false; result = g; show(g); spinBtn.textContent = "Spin again"; spinBtn.disabled = false; goBtn.disabled = false; goBtn.focus(); }, reduce ? 0 : SPIN_MS);
  };

  let shut = false;
  const finish = () => {
    if (shut) return;
    shut = true; clearTimeout(timer);
    document.removeEventListener("keydown", onKey, true);
    closeAnimated(bg, { remove: true, backdrop: true });
    if (prev?.isConnected) try { prev.focus(); } catch { /* refuses focus */ }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); finish(); return; }
    if (e.key !== "Tab") return;
    const f = ([close, chartSel, topSel, spinBtn, goBtn] as HTMLElement[]).filter((x) => !(x as HTMLButtonElement).disabled);
    const i = f.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
  };
  close.addEventListener("click", finish);
  bg.addEventListener("mousedown", (e) => { if (e.target === bg) finish(); });
  chartSel.addEventListener("change", () => { cur = sorts.find((s) => s.id === chartSel.value); fillTop(); reset(); });
  topSel.addEventListener("change", () => { top = Number(topSel.value) || top; reset(); });
  spinBtn.addEventListener("click", spin);
  goBtn.addEventListener("click", (e) => { if (e.isTrusted && result) { const id = result.rootPlaceId; finish(); location.assign(`/games/${id}`); } });
  document.addEventListener("keydown", onKey, true);
  document.body.append(bg);
  close.focus();

  const load = () => {
    stage.replaceChildren(h("div", { class: "rx-roul-msg" }, "Loading the charts…"));
    loadSorts().then((list) => {
      if (shut) return;
      sorts = list;
      if (!list.length) return idle("Roblox returned no charts to pick from.");
      chartSel.replaceChildren(...list.map((s) => h("option", { value: s.id }, s.name)));
      chartSel.disabled = topSel.disabled = false;
      cur = list[0]; fillTop(); reset(); spinBtn.focus();
    }, () => {
      if (shut) return;
      const retry = h("button", { type: "button", class: "rx-roul-btn" }, "Try again");
      retry.addEventListener("click", load);
      stage.replaceChildren(h("div", { class: "rx-roul-res" }, h("div", { class: "rx-roul-msg" }, "Couldn't load the charts."), retry));
    });
  };
  load();
}

// ── banner + simple mode ─────────────────────────────────────────────────
let banner: HTMLElement | null = null;
let want = false;
function buildBanner(): HTMLElement {
  const open = h("button", { type: "button", class: "rx-roul-btn", "aria-haspopup": "dialog" }, icon("dice", 16), "Open roulette");
  open.addEventListener("click", openRoulette);
  return h("div", { id: "rx-roul-banner", role: "region", "aria-label": "Discovery Roulette" }, dice(),
    h("div", { class: "rx-roul-txt" }, h("span", { class: "rx-roul-t" }, "Discovery Roulette"), h("span", { class: "rx-roul-s" }, "Jump into a random game from a chart.")), open);
}
/** Put the banner under the filter pills (or under the Charts title). Roblox's React page can redraw and drop it: put back a few times, not polled. */
function place(): boolean {
  if (!want || !banner) return false;
  if (banner.isConnected) return true;
  const at = document.querySelector(FILTERS) ?? document.querySelector(HEADER);
  if (!at) return false;
  at.after(banner);
  return true;
}
async function mountBanner(): Promise<void> {
  banner ??= buildBanner();
  if (place()) return;
  await waitFor(HEADER, 20000);
  place();
  for (const ms of [2500, 6000, 12000]) setTimeout(place, ms);
}

const SIMPLE = `${HEADER},${FILTERS}{display:none!important}`;
function apply(s: Settings): void {
  injectStyle("rx-roul-style", CSS);
  injectStyle("rx-simple-charts", s["discover.simple"] === true ? SIMPLE : "");
  want = s["discover.roulette"] === true;
  if (!want) { banner?.remove(); return; }
  void mountBanner();
  banner?.classList.toggle("rx-roul-compact", s["discover.simple"] === true); // Simple mode keeps the roulette as one small button
}
void loadSettings().then(apply);
watchSettings(apply);
