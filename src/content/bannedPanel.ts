// Lazy module (content/banned-ui.js), imported by content/banned.ts on /banned-users/<id>/profile only.
// One row of cards with four tabs: Wearing, Outfits, Inventory, Friends. Each tab asks Roblox's public read endpoints the
// first time it is opened (logic and its tests: shared/bannedViews.ts). Nothing is stored beyond this page; read-only.
import { h, injectStyle } from "../shared/dom";
import { getCatalogDetails, getFriends, getUsersByIds, rbx, thumb, type AvatarAsset, type CatalogItem } from "../shared/api";
import { groupAssets, itemTile } from "../shared/avatarView";
import { icon } from "../shared/icons";
import { canViewUrl, categoriesFor, itemLink, normaliseInventory, requestUrl, type Category, type RawInv, type Row } from "../shared/inventory";
import { createPanel, Feed, friendRows, LOADING, nameFiller, perPage, tabKey, type Friend, type TabDef, type View } from "../shared/bannedViews";

const CSS = `
#rx-bp .rx-bp-tabs{display:flex;border-bottom:1px solid var(--rx-line);margin-bottom:12px}
#rx-bp [role=tab]{position:relative;height:44px;padding:0 14px;border:0;background:none;color:var(--rx-text-muted);font:600 16px var(--rx-font);cursor:pointer}
#rx-bp [role=tab]:first-child{padding-left:2px}
#rx-bp [role=tab]:hover{color:var(--rx-text-strong)}
#rx-bp [role=tab][aria-selected=true]{color:var(--rx-text-strong);font-weight:700}
#rx-bp [role=tab][aria-selected=true]::after{content:"";position:absolute;left:14px;right:14px;bottom:-1px;height:3px;border-radius:2px;background:var(--rx-text-strong)}
#rx-bp [role=tab]:first-child::after{left:2px}
#rx-bp .rx-bp-bar{display:flex;align-items:center;gap:8px;min-height:32px;margin-bottom:12px}
#rx-bp .rx-cats{display:flex;flex-wrap:wrap;gap:6px;min-width:0}
#rx-bp .rx-cats button,#rx-bp select{height:30px;padding:0 12px;border-radius:var(--rx-pill);border:1px solid var(--rx-line);background:var(--rx-surface-2);color:var(--rx-text);font:600 13px/1 var(--rx-font);cursor:pointer}
#rx-bp .rx-cats button:hover,#rx-bp select:hover{border-color:var(--rx-line-strong)}
#rx-bp .rx-cats button[aria-pressed=true]{background:var(--rx-primary);color:var(--rx-on-primary);border-color:transparent}
#rx-bp .rx-cats b{font-weight:600;opacity:.7;margin-left:5px;font-variant-numeric:tabular-nums}
#rx-bp select{max-width:240px;border-radius:var(--rx-r2)}
#rx-bp .rx-bp-range{margin-left:auto;font-size:13px;color:var(--rx-text-muted);font-variant-numeric:tabular-nums;white-space:nowrap}
#rx-bp .rx-bp-pg{flex:none;width:32px;height:32px;padding:0;border-radius:50%;border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:var(--rx-text-strong);display:flex;align-items:center;justify-content:center;cursor:pointer}
#rx-bp .rx-bp-pg:disabled{opacity:.35;cursor:default}
#rx-bp .rx-bp-pg.rx-prev svg{transform:scaleX(-1)}
#rx-bp .rx-bp-row{display:grid;grid-template-columns:repeat(var(--n,6),minmax(0,1fr));gap:12px;border-radius:var(--rx-r2)}
#rx-bp .rx-bp-row>.rx-msg{grid-column:1/-1;opacity:1;color:var(--rx-text-muted)}
#rx-bp :focus-visible{outline:2px solid var(--rx-emph);outline-offset:2px}
`;

type Ref = { id: number; name: string };
const card = (href: string | null, img: Promise<string | null>, name: string, sub: string | null) => {
  const pic = h("img", { class: "rx-img", alt: "", decoding: "async", loading: "lazy" });
  void img.then((u) => u && (pic.src = u));
  const kids = [h("div", { class: "rx-imgwrap" }, pic), h("div", { class: "rx-name" }, name), sub ? h("div", { class: "rx-price" }, sub) : null];
  return href ? h("a", { class: "rx-tile", href, title: name }, ...kids) : h("div", { class: "rx-tile", title: name }, ...kids);
};

/** `assets` null = the avatar call failed; the other tabs still work. */
export function bannedPanel(uid: number, assets: AvatarAsset[] | null, showPrices: boolean): HTMLElement {
  injectStyle("roxtra-banned-panel", CSS);
  const details = new Map<number, CatalogItem>();
  const priced = async (ids: number[]) => {
    const todo = ids.filter((id) => !details.has(id));
    if (!showPrices || !todo.length) return false;
    for (const [id, d] of await getCatalogDetails(todo)) details.set(id, d);
    return true;
  };

  // Wearing: Roblox's editor has one Clothing category; layered clothes belong in it (same as the profile row)
  const worn = new Map<string, AvatarAsset[]>([["All", assets ?? []]]);
  for (const g of groupAssets(assets ?? [])) {
    const name = g.title === "Layered clothing" ? "Clothing" : g.title;
    worn.set(name, [...(worn.get(name) ?? []), ...g.items]);
  }

  // Inventory: every Roblox call waits on can-view-inventory saying exactly true
  let gate: Promise<void> | null = null;
  const canView = () => (gate ??= rbx<{ canView?: unknown }>(canViewUrl(uid), { ttl: 0 }).then((r) => {
    if (r?.canView !== true) throw { kind: "private" };
  }, (e) => { if (!(e?.status >= 400 && e.status < 500 && e.status !== 429)) gate = null; throw e; }));
  // badges, passes and places need other thumbnail kinds; the rest are assets
  const cats = categoriesFor("inventory").filter((c) => ![9, 21, 34].includes(c.id));
  const catOf = (id: string) => cats.find((c) => String(c.id) === id)!;

  const tabs: TabDef[] = [
    {
      id: "wearing", label: "Wearing",
      filters: assets?.length ? [...worn].map(([id, list]) => ({ id, label: id, count: list.length })) : undefined,
      open: (f) => Feed.of(worn.get(f || "All") ?? []),
      empty: assets ? "No avatar items are available for this user." : "Couldn't load this user's avatar.",
      decorate: (rows) => priced((rows as AvatarAsset[]).map((a) => a.id)),
    },
    {
      id: "outfits", label: "Outfits",
      open: () => new Feed<Ref>(async (cursor) => {
        const r = await rbx<{ data?: Ref[]; paginationToken?: string }>(`https://avatar.roblox.com/v2/avatar/users/${uid}/outfits?outfitType=Avatar&page=1&itemsPerPage=50&isEditable=true`
          + (cursor ? `&paginationToken=${encodeURIComponent(cursor)}` : ""), { ttl: 0, retry429: false });
        return { rows: (r.data ?? []).filter((o) => Number.isSafeInteger(o?.id)), next: r.paginationToken || null };
      }),
      empty: "No saved outfits.",
      msgs: { unavailable: "Roblox doesn't share saved outfits for this account." },
    },
    {
      id: "inventory", label: "Inventory", select: true,
      filters: cats.map((c) => ({ id: String(c.id), label: c.label, group: c.group })),
      open: (f) => {
        const cat = catOf(f);
        return new Feed<Row>(async (cursor) => {
          await canView();
          const r = await rbx<{ data?: RawInv[]; nextPageCursor?: string | null }>(requestUrl("inventory", uid, cat, cursor || null, "Desc"), { ttl: 0, retry429: false });
          return { rows: normaliseInventory(r.data ?? [], cat.id === 0), next: r.nextPageCursor || null };
        });
      },
      empty: "Nothing in this category.",
      msgs: { unavailable: "Roblox doesn't share this inventory for this account.", private: "This inventory is private.", denied: "Roblox didn't share this inventory with you." },
      decorate: (rows, first, n, f) => (catOf(f).prices ? priced((rows as Row[]).slice(first, first + n).map((r) => r.assetId)) : Promise.resolve(false)),
    },
    {
      id: "friends", label: "Friends",
      open: () => new Feed<Friend>(async () => ({ rows: friendRows((await getFriends(uid)).data), next: null })),
      empty: "No friends.",
      msgs: { unavailable: "Roblox doesn't share friends for this account.", denied: "Roblox didn't share this friend list with you." },
      explain: async (kind) => {
        if (kind !== "denied" && kind !== "unavailable") return null;
        const { count } = await rbx<{ count?: unknown }>(`https://friends.roblox.com/v1/users/${uid}/friends/count`, { ttl: 60_000 });
        return typeof count === "number" ? (count ? `${count.toLocaleString()} friends. Roblox didn't share the list with you.` : "No friends.") : null;
      },
      decorate: nameFiller(async (ids) => (await getUsersByIds(ids)).data),
    },
  ];

  const tile = (tab: string, filter: string, x: unknown): HTMLElement => {
    if (tab === "wearing") return itemTile(x as AvatarAsset, details.get((x as AvatarAsset).id));
    if (tab === "outfits") return card(null, thumb("users/outfits", (x as Ref).id), (x as Ref).name, null);
    if (tab === "friends") {
      const f = x as Friend;
      return card(`/users/${f.id}/profile`, thumb("users/avatar-headshot", f.id), f.displayName || f.name || `ID ${f.id}`, f.name ? "@" + f.name : null);
    }
    const r = x as Row, cat: Category = catOf(filter);
    return cat.prices ? itemTile({ id: r.assetId, name: r.name, assetType: { id: cat.id, name: cat.label } }, details.get(r.assetId))
      : card(itemLink(cat, r.assetId), thumb("assets", r.assetId), r.name, null);
  };

  const tabBtns = tabs.map((t, i) => h("button", {
    type: "button", role: "tab", id: "rx-bp-" + t.id, "aria-controls": "rx-bp-row", "aria-selected": String(!i), tabindex: i ? "-1" : "0",
    onclick: () => void panel.select(t.id),
    onkeydown: (e: KeyboardEvent) => {
      const j = tabKey(e.key, i, tabs.length);
      if (j < 0) return;
      e.preventDefault(); tabBtns[j].focus(); void panel.select(tabs[j].id);
    },
  }, t.label));
  const filters = h("div", { class: "rx-cats" });
  const range = h("span", { class: "rx-bp-range", "aria-live": "polite" });
  const pg = (dir: -1 | 1) => h("button", { type: "button", class: "rx-bp-pg " + (dir < 0 ? "rx-prev" : "rx-next"), "aria-label": dir < 0 ? "Previous" : "Next",
    onclick: () => void panel.page(dir) }, icon("chevron-right", 16));
  const prev = pg(-1), next = pg(1);
  const row = h("div", { class: "rx-bp-row", id: "rx-bp-row", role: "tabpanel", tabindex: "0", "aria-labelledby": "rx-bp-wearing",
    onkeydown: (e: KeyboardEvent) => {
      if (e.target !== row || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      e.preventDefault(); void panel.page(e.key === "ArrowLeft" ? -1 : 1);
    } });

  let drawn = "";
  const render = (v: View) => {
    const t = tabs.find((x) => x.id === v.tab)!;
    tabBtns.forEach((b, i) => { const on = tabs[i] === t; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; });
    row.setAttribute("aria-labelledby", "rx-bp-" + t.id);
    if (drawn !== t.id) { // filter control: built once per tab switch, so focus stays on it while filtering
      drawn = t.id;
      if (!t.filters) filters.replaceChildren();
      else if (t.select) {
        const sel = h("select", { "aria-label": "Inventory category", onchange: () => void panel.filter(sel.value) },
          [...new Set(t.filters.map((f) => f.group))].map((g) => h("optgroup", { label: g ?? "" },
            t.filters!.filter((f) => f.group === g).map((f) => h("option", { value: f.id }, f.label)))));
        filters.replaceChildren(sel);
      } else {
        filters.replaceChildren(...t.filters.map((f) => h("button", { type: "button", "data-id": f.id, onclick: () => void panel.filter(f.id) },
          f.label, h("b", null, String(f.count)))));
      }
    }
    for (const b of filters.querySelectorAll<HTMLElement>("button[data-id]")) b.setAttribute("aria-pressed", String(b.dataset.id === v.filter));
    const sel = filters.querySelector("select"); if (sel) sel.value = v.filter;
    range.textContent = v.label;
    prev.disabled = !v.prev; next.disabled = !v.next;
    // a message has no pages: no pager, and no toolbar at all without filters. Loading keeps the space so cards don't shift it.
    bar.style.display = v.msg && v.msg !== LOADING && !t.filters ? "none" : "";
    for (const el of [range, prev, next]) el.style.visibility = v.msg ? "hidden" : "";
    row.replaceChildren(...(v.msg ? [h("div", { class: "rx-msg" }, v.msg)] : v.items.map((x) => tile(t.id, v.filter, x))));
  };

  const bar = h("div", { class: "rx-bp-bar" }, filters, range, prev, next);
  const panel = createPanel(tabs, render);
  const root = h("div", { id: "rx-bp" },
    h("div", { class: "rx-bp-tabs", role: "tablist", "aria-label": "Avatar, outfits, inventory and friends" }, tabBtns),
    bar, row);
  new ResizeObserver(() => {
    if (!row.clientWidth) return; // detached or hidden
    const n = perPage(row.clientWidth);
    row.style.setProperty("--n", String(n));
    void panel.resize(n);
  }).observe(row);
  void panel.show();
  return root;
}
