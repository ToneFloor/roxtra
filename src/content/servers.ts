// Server browser on /games/:placeId/*. Lazy: nothing is fetched until the panel is actually visible,
// because Roblox rate-limits this endpoint to ~3 requests/minute.
import { loadSettings, type Settings } from "../shared/settings";
import { h, injectStyle, waitFor } from "../shared/dom";
import { deferToRoGold } from "../shared/coexist";
import { ApiError, getServers, type Server } from "../shared/api";

const CSS = `
#rx-servers{margin:0 0 18px;padding:14px;border-radius:var(--rx-radius,12px);background:var(--color-surface-100,#f5f5f7);color:var(--color-content-default,#333)}
#rx-servers .rx-bar{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;margin-bottom:10px}
#rx-servers h3{margin:0;font-size:17px;font-weight:700;color:var(--color-content-emphasis,inherit)}
#rx-servers .rx-sp{flex:1}
#rx-servers select,#rx-servers button{font:600 13px system-ui,sans-serif;color:inherit;background:var(--color-surface-200,#fff);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:8px;padding:5px 10px;cursor:pointer}
#rx-servers button:hover:not(:disabled){border-color:var(--color-selection-start,#335fff)}
#rx-servers button:disabled{opacity:.5;cursor:default}
#rx-servers label{font-size:13px;display:flex;gap:5px;align-items:center;cursor:pointer}
#rx-servers .rx-row{display:grid;grid-template-columns:78px 1fr 64px 64px auto;gap:10px;align-items:center;padding:7px 0;border-top:1px solid var(--color-common-divider,rgba(128,128,128,.2));font-size:13px}
#rx-servers .rx-count{font-weight:700;font-variant-numeric:tabular-nums}
#rx-servers .rx-meter{height:6px;border-radius:3px;background:var(--color-surface-300,#ddd);overflow:hidden}
#rx-servers .rx-meter i{display:block;height:100%;background:var(--color-selection-start,#335fff)}
#rx-servers .rx-ping{font-variant-numeric:tabular-nums}
#rx-servers .rx-good{color:#2e9e4f}.rx-mid{color:#c98a00}.rx-bad{color:#d6453d}
#rx-servers a.rx-join{background:var(--color-selection-start,#335fff);color:#fff!important;text-decoration:none;border-radius:8px;padding:5px 14px;font-weight:700}
#rx-servers .rx-msg{padding:14px 0;opacity:.75}
@media (max-width:560px){#rx-servers .rx-row{grid-template-columns:64px 1fr auto}#rx-servers .rx-fps,#rx-servers .rx-ping{display:none}}
`;

type Sort = "fewest" | "most" | "ping";
const placeId = Number(/\/games\/(\d+)/.exec(location.pathname)?.[1] ?? 0);

function mount(host: HTMLElement) {
  injectStyle("roxtra-servers", CSS);
  let sort: Sort = "fewest";
  let hideFull = false;
  let servers: Server[] = [];
  let cursor: string | null = null;
  let loadedOrder: "Asc" | "Desc" | null = null;
  let note = "";
  let cooldownTimer = 0;

  const list = h("div");
  const status = h("div", { class: "rx-msg" });
  const refresh = h("button", { onclick: () => load(true) }, "Refresh");
  const more = h("button", { onclick: () => load(false) }, "Load more");
  const quick = h("button", { title: "Join the emptiest server that isn't full", onclick: () => {
    const s = visible().find((x) => x.playing < x.maxPlayers);
    if (s) location.href = joinUrl(s);
  } }, "Join smallest");
  const sortSel = h("select", { onchange: () => { sort = sortSel.value as Sort; sort === "ping" ? render() : load(true); } },
    h("option", { value: "fewest" }, "Fewest players"), h("option", { value: "most" }, "Most players"), h("option", { value: "ping" }, "Best ping"));
  const fullCb = h("input", { type: "checkbox", onchange: () => { hideFull = fullCb.checked; render(); } });
  const root = h("section", { id: "rx-servers" },
    h("div", { class: "rx-bar" }, h("h3", null, "Server browser"), h("span", { class: "rx-sp" }), sortSel,
      h("label", null, fullCb, "Hide full"), quick, refresh),
    list, status, h("div", { style: { marginTop: "8px" } }, more));

  const joinUrl = (s: Server) => `https://www.roblox.com/games/start?placeId=${placeId}&gameInstanceId=${s.id}`;
  const order = (): "Asc" | "Desc" => (sort === "most" ? "Desc" : "Asc");

  function visible(): Server[] {
    let v = hideFull ? servers.filter((s) => s.playing < s.maxPlayers) : [...servers];
    if (sort === "ping") v.sort((a, b) => (a.ping ?? 9e9) - (b.ping ?? 9e9));
    return v;
  }

  function row(s: Server): HTMLElement {
    const pct = Math.round((s.playing / s.maxPlayers) * 100);
    const cls = s.ping < 120 ? "rx-good" : s.ping < 220 ? "rx-mid" : "rx-bad";
    const full = s.playing >= s.maxPlayers;
    return h("div", { class: "rx-row" },
      h("span", { class: "rx-count" }, `${s.playing} / ${s.maxPlayers}`),
      h("div", { class: "rx-meter" }, h("i", { style: { width: `${pct}%` } })),
      h("span", { class: "rx-ping " + cls }, s.ping != null ? `${Math.round(s.ping)} ms` : "-"),
      h("span", { class: "rx-fps" }, s.fps != null ? `${Math.round(s.fps)} fps` : "-"),
      full ? h("span", { style: { opacity: ".6" } }, "Full") : h("a", { class: "rx-join", href: joinUrl(s) }, "Join"));
  }

  function render() {
    const v = visible();
    list.replaceChildren(...v.slice(0, 200).map(row));
    status.textContent = note || (servers.length ? `${v.length} shown · ${servers.length} loaded` : "");
    more.style.display = cursor ? "" : "none";
  }

  function cooldown(sec: number) {
    refresh.disabled = more.disabled = true;
    let left = Math.ceil(sec);
    clearInterval(cooldownTimer);
    note = `Roblox limits server lookups. Try again in ${left}s.`;
    status.textContent = note;
    cooldownTimer = window.setInterval(() => {
      left--;
      if (left <= 0) { clearInterval(cooldownTimer); refresh.disabled = more.disabled = false; note = ""; render(); }
      else status.textContent = `Roblox limits server lookups. Try again in ${left}s.`;
    }, 1000);
  }

  async function load(fresh: boolean) {
    refresh.disabled = more.disabled = true;
    note = "";
    status.textContent = "Loading servers…";
    try {
      const useCursor = !fresh && loadedOrder === order() ? cursor ?? "" : "";
      const r = await getServers(placeId, order(), useCursor);
      if (useCursor) servers = servers.concat(r.data.filter((n) => !servers.some((o) => o.id === n.id)));
      else servers = r.data;
      cursor = r.nextPageCursor;
      loadedOrder = order();
      refresh.disabled = more.disabled = false;
      render();
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) cooldown(e.retryAfter);
      else { note = "Couldn't load servers."; refresh.disabled = more.disabled = false; render(); }
    }
  }

  host.prepend(root);
  // Fetch only once the panel is actually on screen (the Servers tab is hidden until clicked).
  const io = new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) { io.disconnect(); load(true); }
  });
  io.observe(root);
}

loadSettings().then(async (s: Settings) => {
  if (!s["servers.enabled"] || !placeId) return;
  if (await deferToRoGold(s)) return;
  const host = await waitFor<HTMLElement>("#game-instances", 15000);
  if (host) mount(host);
});
