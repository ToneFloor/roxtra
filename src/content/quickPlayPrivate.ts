// Private servers next to Quick Play (lazy module content/privatequick-ui.js, pages/home.ts + discover.ts while discover.quickPlay and
// discover.quickPlayPrivate are on). A small "Private" button on the hovered game picture opens the private servers you can join for that
// game. One request per click; Join is your own click through Roblox's launch (shared/launch.ts). Nothing at load.
// Adapted from RoValra (GPL-3.0) src/content/features/games/quickplay.js (private servers menu)@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { rbx } from "../shared/api";
import { joinGame, showLaunch } from "../shared/launch";
import { TILE, THUMB, tileIds } from "../shared/tiles";
import { normalizePrivateRows } from "../shared/servers";

const CSS = `
:where([data-rx-pq]){position:relative}
.rx-pq{display:none;position:absolute;z-index:6;height:24px;padding:0 8px;border:1px solid var(--rx-line);border-radius:var(--rx-pill);background:color-mix(in srgb,var(--rx-surface-0) 86%,transparent);color:var(--rx-text-strong);font:700 11px/22px var(--rx-font);cursor:pointer}
[data-rx-pq]:hover>.rx-pq,[data-rx-pq]:focus-within>.rx-pq{display:block}
#rx-pq-pop{position:fixed;z-index:10060;width:300px;max-width:calc(100vw - 16px);max-height:min(360px,60vh);overflow:auto;padding:10px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2);font:13px/1.35 var(--rx-font)}
#rx-pq-pop b{color:var(--rx-text-strong)}
#rx-pq-pop .rx-pq-row{display:flex;gap:8px;align-items:center;padding:6px 0;border-top:1px solid var(--rx-line)}
#rx-pq-pop .rx-pq-tx{flex:1;min-width:0}#rx-pq-pop .rx-pq-tx>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-pq-pop .rx-pq-tx span{font-size:12px;color:var(--rx-text-muted)}
#rx-pq-pop button{flex:none;font:700 12px var(--rx-font);border:0;border-radius:var(--rx-r2);padding:5px 12px;background:var(--rx-primary);color:var(--rx-on-primary);cursor:pointer}
@media (hover:none){.rx-pq{display:none!important}}
`;
let s: Settings | null = null;
const on = () => !!s?.["discover.quickPlay"] && !!s?.["discover.quickPlayPrivate"];

/** A corner of the picture that the tile hover buttons (tileButtons.ts) leave free with the current switches; null = none. */
function corner(): { v: "top" | "bottom"; h: "left" | "right" } | null {
  const t = (k: string) => !!s?.["discover.tileButtons"] && !!s?.[k];
  if (!t("discover.tileInfo") && !t("discover.tileServers") && !t("discover.tileFriends")) return { v: "bottom", h: "right" };
  if (!t("discover.tilePlaylist") && !t("discover.tileHide") && !t("discover.tileRandom")) return { v: "top", h: "left" };
  return null;
}

function close() { const p = document.getElementById("rx-pq-pop"); if (p) closeAnimated(p, { remove: true }); }

async function open(btn: HTMLElement, card: Element) {
  close();
  const a = card.querySelector('a[href*="/games/"], a[href*="placeId="]');
  const ids = tileIds(a?.getAttribute("href"), card.querySelector("a.game-card-link[id]")?.id ?? null);
  const title = card.querySelector(".game-card-name, [data-sdui-text].text-title-medium")?.textContent?.trim() ?? "";
  const r = btn.getBoundingClientRect();
  const body = h("div", null, "Loading private servers…");
  const pop = h("div", { id: "rx-pq-pop", role: "dialog", "aria-label": "Private servers" }, h("b", null, title || "Private servers"), body);
  pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - 308))}px`;
  pop.style.top = `${Math.max(8, Math.min(r.bottom + 4, innerHeight - 370))}px`;
  document.body.append(pop);
  try {
    let placeId = ids.placeId;
    if (!placeId && ids.universeId) placeId = Number((await rbx<{ data?: { rootPlaceId?: number }[] }>(`https://games.roblox.com/v1/games?universeIds=${ids.universeId}`, { ttl: 600_000, retry429: false })).data?.[0]?.rootPlaceId) || 0;
    if (!placeId) throw new Error("no place");
    const res = await rbx<{ data?: unknown[] }>(`https://games.roblox.com/v1/games/${placeId}/private-servers?limit=25&sortOrder=Desc`, { private: true, ttl: 30_000, retry429: false });
    const rows = normalizePrivateRows(res.data).filter((x) => x.accessCode);
    body.replaceChildren(...(rows.length ? rows.map((x) => h("div", { class: "rx-pq-row" },
      h("div", { class: "rx-pq-tx" }, h("b", { title: x.name }, x.name), h("span", null, `${x.owner} · ${x.playing}/${x.max}`)),
      h("button", { type: "button", onclick: (e: Event) => {
        if (!e.isTrusted) return;
        void joinGame({ kind: "private", placeId, accessCode: x.accessCode! });
        showLaunch({ kind: "server", title, names: [] });
        close();
      } }, "Join"))) : ["No private server you can join for this game."]));
  } catch (e) {
    body.textContent = (e as { status?: number })?.status === 429 ? "Roblox limits server lookups. Try again in a minute." : "Couldn't load private servers. Are you signed in?";
  }
}

function over(e: Event) {
  if (!on() || (e as PointerEvent).pointerType === "touch") return;
  const card = (e.target as Element | null)?.closest?.<HTMLElement>(TILE);
  const pic = card?.querySelector<HTMLElement>(THUMB);
  if (!card || !pic || !card.querySelector('a[href*="/games/"], a[href*="placeId="], a.game-card-link[id]')) return;
  const at = corner();
  let btn = card.querySelector<HTMLButtonElement>(":scope>.rx-pq");
  if (!at) { btn?.remove(); return; }
  if (!btn) {
    btn = h("button", { type: "button", class: "rx-pq", title: "Private servers of this game" }, "Private");
    btn.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); void open(btn!, card); });
    card.setAttribute("data-rx-pq", "");
    card.append(btn);
  }
  const c = card.getBoundingClientRect(), p = pic.getBoundingClientRect();
  if (!p.width) return;
  Object.assign(btn.style, { top: "", left: "", right: "", bottom: "" });
  btn.style.top = at.v === "top" ? `${p.top - c.top + 6}px` : `${p.bottom - c.top - 30}px`;
  if (at.h === "left") btn.style.left = `${p.left - c.left + 6}px`;
  else btn.style.right = `${c.right - p.right + 6}px`;
}

function start() {
  injectStyle("roxtra-privatequick", CSS);
  document.addEventListener("pointerover", over, { passive: true });
  document.addEventListener("focusin", over, { passive: true });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  document.addEventListener("pointerdown", (e) => { if (!(e.target as Element).closest?.("#rx-pq-pop, .rx-pq")) close(); });
  addEventListener("scroll", (e) => { if (!(e.target instanceof Element && e.target.closest("#rx-pq-pop"))) close(); }, { capture: true, passive: true });
}
void loadSettings().then((v) => { s = v; start(); });
watchSettings((v) => { s = v; if (!on()) { close(); document.querySelectorAll(".rx-pq").forEach((b) => b.remove()); } });
