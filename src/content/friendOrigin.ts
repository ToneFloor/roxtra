// "Friended from ..." (profile.friendedFrom, lazy content/friendorigin-ui.js): where a friendship started, from Roblox's own friend
// insights. On a friend's profile it is a section of the About dialog; on your own Friends list it is a line under each card
// (one request per batch of new cards). Read-only.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/friends/friendsSince.js@4c2206d. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { parseOrigins } from "../shared/rvProfile";

const insights = (ids: number[], rankingStrategy: string) =>
  rbx<unknown>("https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights", {
    method: "POST", body: { userIds: ids.map(String), rankingStrategy }, ttl: 300_000, private: true, retry429: false,
  }).then(parseOrigins, () => new Map<number, string>());

async function origins(ids: number[]): Promise<Map<number, string>> {
  const out = await insights(ids, "tc_info_boost");
  const missing = ids.filter((id) => !out.has(id));
  if (missing.length) for (const [id, t] of await insights(missing, "profile_info_boost")) out.set(id, t);
  return out;
}

function about(uid: number) {
  const MORE = ".profile-platform-container .more-btn";
  let answer: Promise<string | undefined> | undefined;
  document.addEventListener("click", async (e) => {
    if (!(e.target as Element | null)?.closest?.(MORE)) return;
    answer ??= origins([uid]).then((m) => m.get(uid));
    const [head, text] = await Promise.all([waitFor(".foundation-web-dialog-content .group-description-dialog-body-header", 5000), answer]);
    const host = head?.parentElement?.parentElement;
    if (!text || !host?.isConnected || document.getElementById("rx-origin")) return;
    host.append(h("div", { id: "rx-origin", class: "gap-small flex flex-col" },
      h("h3", { class: "group-description-dialog-body-header text-heading-small block", style: { margin: "0" } }, "Connection"),
      h("div", { class: "text-body-medium" }, text)));
  }, true);
}

async function cards() {
  const grid = await waitFor<HTMLElement>("ul.avatar-cards", 20_000);
  if (!grid) return;
  injectStyle("rx-origin-style", ".rx-origin{display:block;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;line-height:16px;color:var(--rx-text-muted)}");
  const known = new Map<number, string | null>();
  const idOf = (li: Element) => Number(/\/users\/(\d+)\//.exec(li.querySelector('a[href*="/users/"]')?.getAttribute("href") ?? "")?.[1] ?? 0);
  let busy = false;
  const mark = async () => {
    // only the Friends tab: requests and followers have no friendship yet
    if (busy || !/^#?!?\/?(friends)?$/i.test(location.hash)) return;
    const lis = [...document.querySelectorAll("ul.avatar-cards > li.avatar-card")];
    const ask = [...new Set(lis.map(idOf).filter((id) => id && !known.has(id)))].slice(0, 100);
    if (ask.length) {
      busy = true;
      const got = await origins(ask);
      for (const id of ask) known.set(id, got.get(id) ?? null);
      busy = false;
      void mark();
    }
    for (const li of lis) {
      const text = known.get(idOf(li)) ?? "";
      let el = li.querySelector<HTMLElement>(".rx-origin");
      if (!text) { el?.remove(); continue; }
      if (!el) { el = h("div", { class: "rx-origin" }); (li.querySelector(".avatar-card-caption") ?? li).append(el); }
      if (el.textContent !== text) el.textContent = el.title = text;
    }
  };
  void mark();
  watchList(grid.closest(".friends-content") ?? grid.parentElement ?? grid, () => void mark(), 300);
}

async function main() {
  if (!(await loadSettings())["profile.friendedFrom"]) return;
  const me = await viewerId();
  if (!me) return;
  const uid = Number(/\/users\/(\d+)\/profile/.exec(location.pathname)?.[1] ?? 0);
  if (uid) { if (uid !== me) about(uid); return; }
  const list = /\/users\/(?:(\d+)\/)?friends/.exec(location.pathname);
  if (list && (!list[1] || Number(list[1]) === me)) await cards();
}
void main();
