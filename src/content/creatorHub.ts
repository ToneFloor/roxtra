// create.roblox.com extras (RoValra ports). Part of content/createstore.js (imported by createStore.ts); each is its own switch:
//   item.animPreview    - Animated Image pages show a blank picture; draw the animation over it (GETs of the asset's own files)
//   item.storeFavorite  - a Favourite button on Creator Store asset pages (writes to your account: default OFF, two clicks)
//   item.offSalePage    - a details card on Creator Store pages Roblox answers "not found" for (off-sale assets)
//   item.placeVersions  - a Download button on each row of a place's version history (assets you can edit; fetched on click)
// Adapted from RoValra (GPL-3.0) src/content/features/create.roblox.com/{animatedImageDownload,favoriteAsset,offSaleCreatePage,
// versionHistoryDownload}.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
// Differences: no page-world fetch rewriting (the off-sale card is our own, on Roblox's not-found page), no RoValra art or strings,
// the preview is drawn on a canvas (no re-encoding), and the favourite write goes through the worker with a confirm click.
import { h, injectStyle } from "../shared/dom";
import { icon } from "../shared/icons";
import { ApiError, rbx } from "../shared/api";
import { assetFileMessage, fetchAssetBytes } from "../shared/assetfile";
import { loadSettings, type Settings } from "../shared/settingsCore";
import { ANIMATED_IMAGE_TYPE, parseAnimation, placeFileName, versionNumber, versionPlaceId, type Frame } from "../shared/rovalraAvcr";

const CSS = `
.rx-ch{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;margin:8px 8px 8px 0;border-radius:8px;border:1px solid rgba(127,127,127,.45);background:transparent;color:inherit;font:600 14px/1.2 "Builder Sans","Gotham SSm",system-ui,sans-serif;cursor:pointer}
.rx-ch:hover{background:rgba(127,127,127,.14)}.rx-ch:disabled{opacity:.55;cursor:default}
.rx-ch[data-rx-arm]{border-color:#e2231a}
.rx-ch-note{display:block;font:400 13px/1.3 "Builder Sans",system-ui,sans-serif;opacity:.8}
.rx-ch-anim{display:block;max-width:100%;max-height:100%;margin:auto;object-fit:contain}
.rx-ch-hidden{display:none!important}
.rx-ch-card{display:flex;gap:16px;flex-wrap:wrap;max-width:720px;margin:24px auto;padding:16px;border:1px solid rgba(127,127,127,.45);border-radius:12px;font:400 14px/1.45 "Builder Sans",system-ui,sans-serif;text-align:left}
.rx-ch-card img{width:150px;height:150px;border-radius:8px;object-fit:contain;background:rgba(127,127,127,.14)}
.rx-ch-card h2{margin:0 0 6px;font-size:20px;line-height:1.2;overflow-wrap:anywhere}
.rx-ch-card>div{flex:1;min-width:220px}
.rx-ch-card p{margin:6px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
.rx-ch-card .rx-ch-meta{opacity:.75}
.rx-ch-ver{height:30px;margin:0 8px 0 0;padding:0 10px;font-size:13px}
`;

type Details = { AssetTypeId?: number; Name?: string; Description?: string; Created?: string; Updated?: string; Creator?: { Name?: string } };
const assetId = () => Number(/^\/store\/asset\/(\d{1,20})/.exec(location.pathname)?.[1] ?? 0);
const details = (id: number) => rbx<Details>(`https://economy.roblox.com/v2/assets/${id}/details`, { ttl: 300_000, retry429: false }).catch(() => null);
const day = (iso: unknown) => (typeof iso === "string" && !isNaN(Date.parse(iso)) ? new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "");

// ── animated image preview ──
async function animPreview(id: number, img: HTMLImageElement) {
  const d = await details(id);
  if (Number(d?.AssetTypeId) !== ANIMATED_IMAGE_TYPE) return;
  const text = new TextDecoder().decode(await fetchAssetBytes(id));
  const frames = parseAnimation(text);
  if (!frames) return;
  const sheets = new Map<number, ImageBitmap>();
  for (const f of frames) if (!sheets.has(f.sheet)) sheets.set(f.sheet, await createImageBitmap(new Blob([(await fetchAssetBytes(f.sheet)) as BlobPart])));
  if (!img.isConnected || assetId() !== id) return;
  const canvas = h("canvas", { class: "rx-ch-anim", "data-rx": "anim-preview", role: "img", "aria-label": `Animation preview: ${d?.Name ?? id}` }) as HTMLCanvasElement;
  canvas.width = frames[0].w; canvas.height = frames[0].h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  img.classList.add("rx-ch-hidden");
  img.after(canvas);
  let i = 0;
  const draw = () => {
    if (!canvas.isConnected) { img.classList.remove("rx-ch-hidden"); return; }
    const f: Frame = frames[i];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(sheets.get(f.sheet)!, f.x, f.y, f.w, f.h, 0, 0, canvas.width, canvas.height);
    i = (i + 1) % frames.length;
    if (frames.length > 1) setTimeout(draw, f.ms);
  };
  draw();
}

// ── favourite ──
async function favorite(id: number, after: Element) {
  const count = h("span", null, "");
  const btn = h("button", { type: "button", class: "rx-ch", "data-rx": "favorite", disabled: true, "aria-pressed": "false" }, icon("star", 16), count) as HTMLButtonElement;
  const note = h("span", { class: "rx-ch-note", role: "status", "aria-live": "polite" });
  after.after(h("div", { "data-rx": "favorite-box" }, btn, note));
  const num = (v: unknown) => (typeof v === "number" && v >= 0 ? v : null);
  const [me, total] = await Promise.all([
    rbx<{ id?: number }>("https://users.roblox.com/v1/users/authenticated", { private: true, ttl: 30_000, retry429: false }).then((u) => Number(u?.id) || 0, () => 0),
    rbx<unknown>(`https://catalog.roblox.com/v1/favorites/assets/${id}/count`, { ttl: 60_000, retry429: false }).then(num, () => null),
  ]);
  let on = false, n = total;
  if (me) on = await rbx<unknown>(`https://catalog.roblox.com/v1/favorites/users/${me}/assets/${id}/favorite`, { ttl: 0, fresh: true, retry429: false }).then((r) => !!r, () => false);
  const render = () => {
    const label = on ? "Remove from favourites" : "Add to favourites";
    count.textContent = (on ? "Favourited" : "Favourite") + (n === null ? "" : ` · ${n.toLocaleString()}`);
    btn.setAttribute("aria-pressed", String(on));
    btn.title = me ? label : "Sign in to favourite";
    btn.firstElementChild?.replaceWith(icon(on ? "star-filled" : "star", 16));
  };
  render();
  if (!me) return;
  btn.disabled = false;
  let armed = 0;
  const disarm = () => { clearTimeout(armed); armed = 0; btn.removeAttribute("data-rx-arm"); note.textContent = ""; };
  btn.addEventListener("click", async (e) => {
    if (!e.isTrusted) return;
    if (!armed) {
      btn.setAttribute("data-rx-arm", "");
      note.textContent = `Click again to ${on ? "remove this from" : "add this to"} your favourites.`;
      armed = window.setTimeout(disarm, 5000);
      return;
    }
    disarm();
    btn.disabled = true;
    const next = !on;
    const r = await chrome.runtime.sendMessage({ type: "rx-cs-favorite", assetId: id, favorite: next, userId: me }).catch(() => null) as { ok?: boolean; error?: string } | null;
    if (r?.ok) { on = next; if (n !== null) n = Math.max(0, n + (next ? 1 : -1)); render(); }
    else note.textContent = r?.error || "Roblox didn't save that. Try again in a moment.";
    btn.disabled = false;
  });
}

// ── off-sale (not found) store pages ──
async function offSale(id: number, errorPage: Element) {
  const d = await details(id);
  if (!d?.Name || !errorPage.isConnected || assetId() !== id) return;
  const pic = h("img", { alt: "" }) as HTMLImageElement;
  const meta = [d.Creator?.Name ? `By ${d.Creator.Name}` : "", day(d.Created) && `Created ${day(d.Created)}`, day(d.Updated) && `Updated ${day(d.Updated)}`, `Asset ${id}`].filter(Boolean).join(" · ");
  const card = h("div", { class: "rx-ch-card", "data-rx": "offsale" }, pic, h("div", null,
    h("h2", null, d.Name), h("div", { class: "rx-ch-meta" }, meta),
    h("p", { class: "rx-ch-meta" }, "Roblox does not show a store page for this asset (it is usually off sale). ROXTRA shows its public details."),
    d.Description ? h("p", null, d.Description.slice(0, 2000)) : null));
  errorPage.prepend(card);
  const t = await rbx<{ data?: { state?: string; imageUrl?: string }[] }>(`https://thumbnails.roblox.com/v1/assets?assetIds=${id}&size=150x150&format=Png`, { ttl: 60_000 }).catch(() => null);
  const url = t?.data?.[0]?.imageUrl;
  if (url) pic.src = url; else pic.remove();
}

// ── place version history ──
async function downloadPlace(placeId: number, version: number) {
  const meta = await rbx<{ locations?: { location?: string }[] }>(`https://assetdelivery.roblox.com/v2/assetId/${placeId}/version/${version}`, { ttl: 0, retry429: false });
  const loc = meta?.locations?.map((l) => l?.location ?? "").find((u) => /^https:\/\/[a-z0-9-]+\.(rbxcdn|roblox)\.com\//i.test(u));
  if (!loc) throw new ApiError(404, "no file");
  const res = await fetch(loc, { credentials: "omit" });
  if (!res.ok) throw new Error(`CDN ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer()); // place files can be large: no parser limit, they are only saved
  const xml = bytes.length > 8 && bytes[0] === 0x3c && bytes[7] !== 0x21;
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
  const name = document.title.split(/\s[-|]\s/)[0] ?? "place";
  const a = h("a", { href: url, download: `${placeFileName(/version history/i.test(name) ? `place-${placeId}` : name, version)}.${xml ? "rbxlx" : "rbxl"}` }) as HTMLAnchorElement;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function versionRows(placeId: number) {
  for (const row of document.querySelectorAll('tr[data-testid^="version-history-"]')) {
    const cells = row.querySelectorAll("td");
    if (!cells.length || row.querySelector(".rx-ch-ver")) continue;
    const version = versionNumber(cells[0].textContent ?? "");
    if (!version) continue;
    const btn = h("button", { type: "button", class: "rx-ch rx-ch-ver", title: `Save version ${version} as a place file` }, icon("arrow-down", 14), "Download") as HTMLButtonElement;
    btn.addEventListener("click", async (e) => {
      e.preventDefault(); e.stopPropagation();
      // React reuses rows when you change page: read the number again at click time
      const v = versionNumber(cells[0].textContent ?? "");
      if (!v) return;
      btn.disabled = true;
      try { await downloadPlace(placeId, v); btn.lastChild!.textContent = "Download"; }
      catch (err) { btn.lastChild!.textContent = "Failed, retry"; btn.title = err instanceof ApiError && (err.status === 401 || err.status === 403) ? "Roblox only shares versions with people who can edit the place." : assetFileMessage(err); }
      finally { btn.disabled = false; }
    });
    cells[cells.length - 1].prepend(btn);
  }
}

// ── one cheap check for the single-page app ──
function start(s: Settings) {
  const anim = s["item.animPreview"] === true, fav = s["item.storeFavorite"] === true, off = s["item.offSalePage"] === true;
  const versions = s["item.assetTools"] === true && s["item.versions"] === true && s["item.placeVersions"] === true;
  if (!anim && !fav && !off && !versions) return;
  injectStyle("rx-creatorhub", CSS);
  let path = "", done = new Set<string>();
  const once = (key: string, run: () => Promise<void>) => { if (!done.has(key)) { done.add(key); void run().catch(() => undefined); } };
  const check = () => {
    if (location.pathname !== path) {
      path = location.pathname; done = new Set();
      document.querySelectorAll("[data-rx=favorite-box],[data-rx=offsale],[data-rx=anim-preview]").forEach((e) => e.remove());
      document.querySelectorAll(".rx-ch-hidden").forEach((e) => e.classList.remove("rx-ch-hidden"));
    }
    const id = assetId();
    if (id) {
      const column = document.querySelector('[data-testid="PLAYWRIGHT_thumbnailColumn"]');
      const img = anim ? column?.querySelector<HTMLImageElement>("img") : null;
      if (img) once("anim", () => animPreview(id, img));
      const buttons = fav ? document.querySelector('[data-testid="assetButtonsTestId"]') : null;
      if (buttons) once("fav", () => favorite(id, buttons));
      const error = off ? document.querySelector('[data-testid="errorPage"]') : null;
      if (error) once("off", () => offSale(id, error));
    }
    const place = versions ? versionPlaceId(location.pathname) : 0;
    if (place) versionRows(place);
  };
  check();
  setInterval(check, 700);
}

void loadSettings().then(start);
