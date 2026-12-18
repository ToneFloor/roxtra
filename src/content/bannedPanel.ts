// Lazy module (content/banned-ui.js), imported by content/banned.ts on /banned-users/<id>/profile only.
// The Wearing row under the 3D avatar, plus Friends and Groups sections like a normal profile. Friends and Groups ask Roblox's
// public read endpoints once each, when their section comes near view (logic and its tests: shared/bannedViews.ts). Read-only, nothing stored.
import { h, injectStyle } from "../shared/dom";
import { getCatalogDetails, getFriends, getUsersByIds, rbx, thumb, type AvatarAsset, type CatalogItem } from "../shared/api";
import { groupAssets, itemTile } from "../shared/avatarView";
import { icon } from "../shared/icons";
import { revealImage } from "../shared/revealApi";
import { REVEAL_CSS } from "../shared/revealDom";
import { createRow, Feed, friendRows, groupRows, FRIEND_CARD, iconFiller, initialOf, LOADING, nameFiller, perPage, type Friend, type Group, type RowDef, type View } from "../shared/bannedViews";

const CSS = `
#rx-banned [hidden]{display:none!important}
#rx-banned .rx-bp-bar{display:flex;align-items:center;gap:8px;min-height:32px;margin-bottom:12px}
#rx-banned .rx-cats{display:flex;flex-wrap:wrap;gap:6px;min-width:0}
#rx-banned .rx-cats button{height:30px;padding:0 12px;border-radius:var(--rx-pill);border:1px solid var(--rx-line);background:var(--rx-surface-2);color:var(--rx-text);font:600 13px/1 var(--rx-font);cursor:pointer}
#rx-banned .rx-cats button:hover{border-color:var(--rx-line-strong)}
#rx-banned .rx-cats button[aria-pressed=true]{background:var(--rx-primary);color:var(--rx-on-primary);border-color:transparent}
#rx-banned .rx-cats b{font-weight:600;opacity:.7;margin-left:5px;font-variant-numeric:tabular-nums}
#rx-banned .rx-bp-pager{margin-left:auto;display:flex;align-items:center;gap:8px}
#rx-banned .rx-bp-range{font-size:13px;color:var(--rx-text-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
#rx-banned .rx-bp-pg{flex:none;width:32px;height:32px;padding:0;border-radius:50%;border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:var(--rx-text-strong);display:flex;align-items:center;justify-content:center;cursor:pointer}
#rx-banned .rx-bp-pg:disabled{opacity:.35;cursor:default}
#rx-banned .rx-bp-pg.rx-prev svg{transform:scaleX(-1)}
#rx-banned .rx-bp-row{display:grid;grid-template-columns:repeat(var(--n,6),minmax(0,1fr));gap:12px;border-radius:var(--rx-r2)}
#rx-banned .rx-bp-row>.rx-msg{grid-column:1/-1;opacity:1;color:var(--rx-text-muted)}
#rx-banned .rx-people .rx-tile{text-align:center}
#rx-banned .rx-people .rx-price{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-banned .rx-round .rx-imgwrap{border-radius:50%;width:min(100%,92px);margin:0 auto}
#rx-banned .rx-bp-row .rx-img:not([src]){visibility:hidden}
#rx-banned .rx-ph.rx-ph-pic{opacity:1;overflow:hidden}
#rx-banned .rx-ini{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:800 28px var(--rx-font);color:var(--rx-text-muted)}
#rx-banned .rx-bp-row :focus-visible,#rx-banned .rx-bp-row:focus-visible,#rx-banned .rx-bp-pg:focus-visible,#rx-banned .rx-cats :focus-visible{outline:2px solid var(--rx-emph);outline-offset:2px}
`;

/** Friend or group card. `img` null = not asked yet (blank until the redraw); a missing or broken picture shows the name's initial. */
const card = (href: string, img: Promise<string | null> | null, name: string, initial: string, sub: string | null) => {
  const pic = h("img", { class: "rx-img", alt: "", decoding: "async", loading: "lazy" });
  const ini = h("span", { class: "rx-ini", "aria-hidden": "true", hidden: true }, initial);
  void img?.then((u) => (u ? (pic.src = u) : noPic(pic)));
  return h("a", { class: "rx-tile", href, title: name }, h("div", { class: "rx-imgwrap" }, ini, pic), h("div", { class: "rx-name" }, name),
    sub ? h("div", { class: "rx-price" }, sub) : null);
};
/** No picture: drop the img (never the browser's broken-image frame); the grey square keeps the size, plus an initial if the card has one. */
const noPic = (img: HTMLImageElement) => {
  img.hidden = true;
  const ini = img.parentElement?.querySelector<HTMLElement>(".rx-ini");
  if (ini?.textContent) ini.hidden = false;
};

/** One paged row: range + arrows, ArrowLeft/Right on the focused row, cards per page from its width. `start` loads it. */
function list(def: RowDef, label: string, tile: (x: unknown) => HTMLElement, onView: (v: View) => void, minCard?: number) {
  const range = h("span", { class: "rx-bp-range", "aria-live": "polite" });
  const pg = (dir: -1 | 1) => h("button", { type: "button", class: "rx-bp-pg " + (dir < 0 ? "rx-prev" : "rx-next"), "aria-label": dir < 0 ? "Previous" : "Next",
    onclick: () => void ctl.page(dir) }, icon("chevron-right", 16));
  const prev = pg(-1), next = pg(1);
  const row = h("div", { class: "rx-bp-row", role: "group", "aria-label": label, tabindex: "0",
    onkeydown: (e: KeyboardEvent) => {
      if (e.target !== row || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      e.preventDefault(); void ctl.page(e.key === "ArrowLeft" ? -1 : 1);
    } });
  // image errors don't bubble: one capture listener covers every card in the row, Wearing's item tiles included
  row.addEventListener("error", (e) => { if (e.target instanceof HTMLImageElement) noPic(e.target); }, true);
  const ctl = createRow(def, (v) => {
    range.textContent = v.label;
    prev.disabled = !v.prev; next.disabled = !v.next;
    onView(v);
    row.replaceChildren(...(v.msg ? [h("div", { class: "rx-msg" }, v.msg)] : v.items.map(tile)));
  });
  const fit = () => {
    if (!row.clientWidth) return; // detached or hidden
    const n = perPage(row.clientWidth, minCard);
    row.style.setProperty("--n", String(n));
    void ctl.resize(n);
  };
  const start = () => { fit(); new ResizeObserver(fit).observe(row); void ctl.show(); };
  return { ctl, row, range, prev, next, pager: h("div", { class: "rx-bp-pager" }, range, prev, next), start };
}

/** Header picture: the banned user's portrait rebuilt from their avatar (shared/revealApi.ts: signed-in viewer, cached, one render at a time),
 *  with the friend cards' head-and-shoulders crop. Swapped in only once loaded: slow, failed or blocked keeps the initial. */
export function portraitInto(slot: HTMLElement, uid: number): void {
  injectStyle("roxtra-banned-panel", CSS);
  injectStyle("roxtra-reveal", REVEAL_CSS);
  void revealImage(uid).then((url) => {
    if (!url) return;
    const img = h("img", { class: "rx-img rx-rv-img", alt: "", decoding: "async",
      onload: () => { slot.classList.add("rx-ph-pic"); slot.replaceChildren(img); } });
    img.src = url;
  });
}

/** Wearing row under the 3D view. `assets` null = the avatar call failed. */
export function wearingRow(assets: AvatarAsset[] | null, showPrices: boolean): HTMLElement {
  injectStyle("roxtra-banned-panel", CSS);
  const details = new Map<number, CatalogItem>();
  // Roblox's editor has one Clothing category; layered clothes belong in it (same as the profile row)
  const worn = new Map<string, AvatarAsset[]>([["All", assets ?? []]]);
  for (const g of groupAssets(assets ?? [])) {
    const name = g.title === "Layered clothing" ? "Clothing" : g.title;
    worn.set(name, [...(worn.get(name) ?? []), ...g.items]);
  }
  const filters = assets?.length ? [...worn].map(([id, l]) => ({ id, label: id, count: l.length })) : undefined;
  const chips = h("div", { class: "rx-cats" }, (filters ?? []).map((f) => h("button", { type: "button", "data-id": f.id, onclick: () => void l.ctl.filter(f.id) },
    f.label, h("b", null, String(f.count)))));
  const l = list({
    filters,
    open: (f) => Feed.of(worn.get(f || "All") ?? []),
    empty: assets ? "No avatar items are available for this user." : "Couldn't load this user's avatar.",
    decorate: async (rows) => {
      const todo = (rows as AvatarAsset[]).map((a) => a.id).filter((id) => !details.has(id));
      if (!showPrices || !todo.length) return false;
      for (const [id, d] of await getCatalogDetails(todo)) details.set(id, d);
      return true;
    },
  }, "Currently wearing", (x) => itemTile(x as AvatarAsset, details.get((x as AvatarAsset).id)), (v) => {
    for (const b of chips.querySelectorAll<HTMLElement>("button[data-id]")) b.setAttribute("aria-pressed", String(b.dataset.id === v.filter));
    // a message has no pages: no pager, and no toolbar at all without filters. Loading keeps the space so cards don't shift it.
    bar.style.display = v.msg && v.msg !== LOADING && !filters ? "none" : "";
    for (const el of [l.range, l.prev, l.next]) el.style.visibility = v.msg ? "hidden" : "";
  });
  const bar = h("div", { class: "rx-bp-bar" }, chips, l.pager);
  queueMicrotask(l.start); // after the caller attaches the row, so the first page already fits its width
  return h("div", { class: "rx-bp" }, bar, l.row);
}

/** A profile section (sibling of Games): heading with count, arrows only when there is more than one page. Loads near view. */
function section(id: string, title: string, def: RowDef, tile: (x: unknown) => HTMLElement, round: boolean, minCard?: number): HTMLElement {
  injectStyle("roxtra-banned-panel", CSS);
  const h2 = h("h2", null, title);
  const l = list(def, title, tile, (v) => {
    h2.textContent = v.count ? `${title} (${v.count.toLocaleString()})` : title;
    l.pager.hidden = !v.prev && !v.next;
  }, minCard);
  l.pager.hidden = true;
  l.row.classList.add("rx-people");
  if (round) l.row.classList.add("rx-round");
  l.row.append(h("div", { class: "rx-msg" }, LOADING));
  const root = h("section", { class: "rx-card", id: "rx-banned-" + id, "data-rx-section": id },
    h("div", { class: "rx-top" }, h2, h("span", { class: "rx-spacer" }), l.pager), l.row);
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect(); l.start();
  }, { rootMargin: "100% 0px" }); // one screen ahead
  io.observe(root);
  return root;
}

// thumb() only caches found pictures; this keeps a missing one from being asked again on every redraw
const heads = new Map<number, Promise<string | null>>();
const headshot = (id: number) => heads.get(id) ?? heads.set(id, thumb("users/avatar-headshot", id)).get(id)!;

export const friendsSection = (uid: number) => section("friends", "Friends", {
  open: () => new Feed<Friend>(async () => ({ rows: friendRows((await getFriends(uid)).data), next: null })),
  empty: "No friends.",
  msgs: { unavailable: "Roblox doesn't share friends for this account.", denied: "Roblox didn't share this friend list with you." },
  explain: async (kind) => {
    if (kind !== "denied" && kind !== "unavailable") return null;
    const { count } = await rbx<{ count?: unknown }>(`https://friends.roblox.com/v1/users/${uid}/friends/count`, { ttl: 60_000 });
    // a zero here may only mean "hidden", so it never becomes "No friends."
    return typeof count === "number" && count > 0 ? `${count.toLocaleString()} friends. Roblox didn't share the list with you.` : null;
  },
  decorate: nameFiller(async (ids) => (await getUsersByIds(ids)).data),
}, (x) => {
  const f = x as Friend;
  return card(`/users/${f.id}/profile`, headshot(f.id), f.displayName || f.name || `ID ${f.id}`, initialOf(f.displayName || f.name), f.name ? "@" + f.name : null);
}, true, FRIEND_CARD); // 8 small portraits in a full-width row

export const groupsSection = (uid: number) => section("groups", "Groups", {
  open: () => new Feed<Group>(async () => ({
    rows: groupRows((await rbx<{ data?: unknown }>(`https://groups.roblox.com/v1/users/${uid}/groups/roles?includeLocked=true`, { ttl: 300_000 })).data), next: null })),
  empty: "No groups.",
  msgs: { unavailable: "Roblox doesn't share groups for this account.", denied: "Roblox didn't share this user's groups with you." },
  decorate: iconFiller((ids) => rbx(`https://thumbnails.roblox.com/v1/groups/icons?groupIds=${ids.join(",")}&returnPolicy=PlaceHolder&size=150x150&format=Webp&isCircular=false`,
    { ttl: 300_000, retry429: false })),
}, (x) => {
  const g = x as Group;
  return card(`/communities/${g.id}/`, g.icon === undefined ? null : Promise.resolve(g.icon || null), g.name, initialOf(g.name), g.role || null);
}, false);
