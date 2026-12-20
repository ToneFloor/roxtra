// Game-page tools ported from RoValra (lazy module content/gametools-ui.js, imported by pages/game.ts while one of its switches is on).
//   games.altText        - an ALT button on carousel pictures that carry a description; click shows it over the picture (no request)
//   games.badgeQuota     - "Free badges: 3 left today" in Roblox's stats row (one badges read per page)
//   games.serverControls - "Restart servers for updates" / "Shut down all servers" in the game's "..." menu, only on experiences you can
//                          manage (one permissions read, only once the menu exists), each behind a confirm. Default OFF (acts on the experience).
// Adapted from RoValra (GPL-3.0) src/content/features/games/thumbnails/altText.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/games/freeBadgeQuota.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Adapted from RoValra (GPL-3.0) src/content/features/games/serverControls.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { confirmDialog } from "../shared/confirm";
import { SERVER_ACTIONS, canManage, parseQuota, quotaText, serverActionRequest, usefulAlt, type ServerAction } from "../shared/gameTools";

const CSS = `
.rx-alt-btn{position:absolute;left:8px;bottom:8px;z-index:11;min-width:0;height:24px;padding:0 7px;border:0;border-radius:var(--rx-r1);background:rgba(0,0,0,.62);color:#fff;font:700 11px/24px var(--rx-font);letter-spacing:.04em;cursor:pointer}
.rx-alt-btn:hover,.rx-alt-btn[aria-expanded=true]{background:rgba(0,0,0,.82)}
.rx-alt-text{position:absolute;left:8px;right:8px;bottom:40px;z-index:11;max-height:60%;overflow:auto;padding:8px 10px;border-radius:var(--rx-r2);background:rgba(0,0,0,.82);color:#fff;font:13px/1.4 var(--rx-font);white-space:pre-wrap}
#game-details-carousel-container:has(.btn-alt-text) .rx-alt-btn{display:none}
li.rx-srvctl>button{display:block;width:100%;text-align:left;background:none;border:0;font:inherit;color:inherit;cursor:pointer}
#rx-gt-toast{position:fixed;top:72px;left:50%;translate:-50% 0;z-index:100003;max-width:min(480px,calc(100% - 24px));padding:10px 16px;border-radius:var(--rx-r2);background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-2);font:600 14px/1.4 var(--rx-font);animation:rx-pop-in var(--rx-dur-3) var(--rx-ease) both}
#rx-gt-toast.rx-bad{background:var(--rx-neg);color:var(--rx-on-neg)}
`;

const meta = () => document.getElementById("game-detail-meta-data");
const universeId = () => { const n = Number(meta()?.dataset.universeId); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

function toast(text: string, bad = false) {
  document.getElementById("rx-gt-toast")?.remove();
  const t = h("div", { id: "rx-gt-toast", role: "status", class: bad ? "rx-bad" : "" }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 5000);
}

// ── ALT text on carousel pictures ───────────────────────────────────────────────────────────
async function altText() {
  const box = await waitFor("#game-details-carousel-container", 15_000);
  if (!box) return;
  const name = () => meta()?.dataset.placeName ?? document.querySelector(".game-title-container h1")?.textContent ?? "";
  const mark = () => {
    for (const img of box.querySelectorAll<HTMLImageElement>(".carousel-item:not(.carousel-video) > img[alt]")) {
      const item = img.parentElement!;
      if (item.querySelector(":scope > .rx-alt-btn")) continue;
      const alt = usefulAlt(img.alt, name());
      if (!alt) continue;
      if (getComputedStyle(item).position === "static") item.style.position = "relative";
      const text = h("div", { class: "rx-alt-text", hidden: true }, alt);
      const btn = h("button", { type: "button", class: "rx-alt-btn", "aria-expanded": "false", "aria-label": "Show picture description", title: "Picture description" }, "ALT");
      btn.addEventListener("click", (e) => {
        e.preventDefault(); e.stopPropagation(); // the carousel must not page on this click
        text.hidden = !text.hidden;
        btn.setAttribute("aria-expanded", String(!text.hidden));
      });
      item.append(btn, text);
    }
  };
  mark();
  watchList(box, mark, 150);
}

// ── Free badge quota in the stats row ───────────────────────────────────────────────────────
async function badgeQuota() {
  const u = universeId();
  if (!u) return;
  const n = parseQuota(await rbx<unknown>(`https://badges.roblox.com/v1/universes/${u}/free-badges-quota`, { ttl: 300_000, retry429: false }).catch(() => null));
  if (n == null) return;
  const row = await waitFor(".game-stat-container", 15_000);
  if (!row || row.querySelector(".rx-bq")) return;
  row.append(h("li", { class: "game-stat rx-bq", title: "Badges this experience can still create for free. Roblox allows 5 free badges per experience every 24 hours." },
    h("p", { class: "text-label text-overflow font-caption-header" }, "Free badges"),
    h("p", { class: "text-lead font-caption-body" }, quotaText(n))));
}

// ── Restart / shut down servers in the "..." menu ───────────────────────────────────────────
async function serverControls() {
  const u = universeId();
  if (!u || (await viewerId()) == null) return;
  const menu = await waitFor("#game-context-menu ul.dropdown-menu", 20_000);
  if (!menu) return;
  // the permission read happens only now (menu present, setting on, signed in); a refusal leaves the menu alone
  const ok = canManage(await rbx<unknown>(`https://develop.roblox.com/v1/universes/multiget/permissions?ids=${u}`, { ttl: 60_000, private: true, retry429: false }).catch(() => null), u);
  if (!ok) return;
  let busy = false;
  const run = async (action: ServerAction) => {
    if (busy) return;
    const a = SERVER_ACTIONS[action];
    const name = meta()?.dataset.placeName ?? "this experience";
    if (!(await confirmDialog({ title: a.title, body: [h("p", { style: { margin: "0 0 8px" } }, h("b", null, name)), a.body], confirm: a.label, danger: a.danger }))) return;
    busy = true;
    try {
      const { url, body } = serverActionRequest(action, u);
      await rbx<unknown>(url, { method: "POST", body, ttl: 0 });
      toast(a.done);
    } catch { toast("Couldn't update the servers. Roblox refused or did not answer.", true); }
    finally { busy = false; }
  };
  const place = () => {
    const m = document.querySelector("#game-context-menu ul.dropdown-menu");
    if (!m || m.querySelector(".rx-srvctl")) return;
    const items = (["restart", "shutdown"] as const).map((k) => h("li", { class: "rx-srvctl", "data-rx": k },
      h("button", { type: "button", role: "menuitem", onclick: (e: Event) => { e.preventDefault(); void run(k); } }, SERVER_ACTIONS[k].label)));
    const anchor = m.querySelector("#rbx-configure-game")?.closest("li") ?? m.querySelector("#rbx-configure-game");
    if (anchor) anchor.after(...items); else m.append(...items);
  };
  place();
  const host = document.getElementById("game-context-menu");
  if (host) watchList(host, place, 100);
}

async function main() {
  if (!/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?games\/\d+/i.test(location.pathname)) return;
  const s: Settings = await loadSettings();
  injectStyle("roxtra-gametools", CSS);
  if (s["games.altText"]) void altText();
  if (s["games.badgeQuota"]) void badgeQuota();
  if (s["games.serverControls"]) void serverControls();
}

void main();
