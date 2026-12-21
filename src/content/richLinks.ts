// Pasted Roblox links in descriptions become pills (icon, name, verified mark). Lazy content/richlinks.js, imported by
// sitemisc.ts on pages with descriptions. Names are looked up only for links that are on screen, at most 40 per page.
// Hovering a player or community pill shows ROXTRA's existing card (peek.*).
// Adapted from RoValra (GPL-3.0) src/content/features/sitewide/richRobloxLinks.js@4c2206d
import { h, injectStyle } from "../shared/dom";
import { rbx, thumb } from "../shared/api";
import { richLink, type LinkType } from "../shared/sitemisc";

type Info = { name: string; verified: boolean };
const CSS = `a.rx-rl{text-decoration:none!important}
.rx-rl-pill{display:inline-flex;align-items:center;gap:4px;max-width:100%;padding:1px 8px 1px 3px;border:1px solid var(--rx-line);border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text-strong);font-weight:600;line-height:20px;vertical-align:bottom}
.rx-rl-pill img{width:18px;height:18px;border-radius:4px;flex:none}.rx-rl-pill img.rx-rl-round{border-radius:50%}
.rx-rl-pill span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rx-rl-pill b{font-size:11px;color:var(--rx-text-muted)}`;

const get = <T>(url: string, body?: unknown) => rbx<T>(url, { ttl: 600_000, retry429: false, ...(body ? { method: "POST" as const, body } : {}) });
type Row = { id: number; name: string; displayName?: string; hasVerifiedBadge?: boolean; creatorHasVerifiedBadge?: boolean; creator?: { hasVerifiedBadge?: boolean } };
const one = (r: Row | undefined): Info | null => r ? { name: r.displayName || r.name, verified: !!(r.hasVerifiedBadge ?? r.creatorHasVerifiedBadge ?? r.creator?.hasVerifiedBadge) } : null;

async function lookup(type: LinkType, id: number): Promise<{ info: Info | null; icon: string | null }> {
  let info: Info | null, iconId = id;
  if (type === "user") info = one((await get<{ data: Row[] }>("https://users.roblox.com/v1/users", { userIds: [id], excludeBannedUsers: false })).data[0]);
  else if (type === "group") info = one((await get<{ data: Row[] }>(`https://groups.roblox.com/v2/groups?groupIds=${id}`)).data[0]);
  else if (type === "place") {
    iconId = (await get<{ universeId: number }>(`https://apis.roblox.com/universes/v1/places/${id}/universe`)).universeId;
    info = iconId ? one((await get<{ data: Row[] }>(`https://games.roblox.com/v1/games?universeIds=${iconId}`)).data[0]) : null;
  } else info = one((await get<{ data: Row[] }>("https://catalog.roblox.com/v1/catalog/items/details", { items: [{ itemType: type === "asset" ? "Asset" : "Bundle", id }] })).data[0]);
  const icon = !info ? null
    : type === "group" || type === "bundle"
      ? (await get<{ data: { imageUrl?: string | null }[] }>(type === "group"
        ? `https://thumbnails.roblox.com/v1/groups/icons?groupIds=${id}&size=150x150&format=Png`
        : `https://thumbnails.roblox.com/v1/bundles/thumbnails?bundleIds=${id}&size=150x150&format=Png`).catch(() => null))?.data[0]?.imageUrl ?? null
      : await thumb(type === "user" ? "users/avatar-headshot" : type === "place" ? "games/icons" : "assets", iconId).catch(() => null);
  return { info, icon };
}

let used = 0;
const seen = new WeakSet<Element>();
const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { io.unobserve(e.target); void pill(e.target as HTMLAnchorElement); }
});

async function pill(a: HTMLAnchorElement): Promise<void> {
  const link = richLink(a.textContent ?? "", a.href, a.getAttribute("href") ?? "");
  if (!link || used >= 40) return;
  used++;
  const { info, icon } = await lookup(link.type, link.id).catch(() => ({ info: null, icon: null }));
  if (!info || !a.isConnected) return;
  injectStyle("rx-rl-style", CSS);
  a.title = a.href;
  a.classList.add("rx-rl");
  a.replaceChildren(h("span", { class: "rx-rl-pill" }, icon ? h("img", { src: icon, alt: "", class: link.type === "user" ? "rx-rl-round" : "" }) : null,
    h("span", null, info.name), info.verified ? h("b", { title: "Verified badge" }, "✔") : null));
}

function scan(): void {
  for (const a of document.querySelectorAll<HTMLAnchorElement>("a.text-link:not(.rx-rl)")) {
    if (seen.has(a) || !richLink(a.textContent ?? "", a.href, a.getAttribute("href") ?? "")) continue;
    seen.add(a); io.observe(a);
  }
}
let t = 0;
new MutationObserver(() => { if (!t) t = window.setTimeout(() => { t = 0; scan(); }, 400); }).observe(document.body, { childList: true, subtree: true });
scan();
