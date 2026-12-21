// create.roblox.com: a Download button on Creator Store asset pages (/store/asset/N) and on your own creations' pages
// (/dashboard/creations/.../N/...). Audio saves as the real .mp3 / .ogg, decals as their image, meshes as .mesh, models as
// .rbxm; clothing as its template .png. Same helpers as the item page File row (shared/itemfile.ts). Read-only GETs, fetched
// only on a click. create.roblox.com is a single-page app, so the button follows the URL.
import { h, injectStyle } from "../shared/dom";
import { icon } from "../shared/icons";
import { rbx } from "../shared/api";
import { assetFileMessage } from "../shared/assetfile";
import { primaryLabel, fileKind } from "../shared/assetkind";
import { primaryDownload, refsOfAsset, saveAsset } from "../shared/itemfile";
import { loadSettings } from "../shared/settingsCore";
import "./creatorHub"; // Creator Hub extras (RoValra ports)

const CSS = `
.rx-cs{display:inline-flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0;font:600 14px/1.2 "Builder Sans","Gotham SSm",system-ui,sans-serif}
.rx-cs button{display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 14px;border-radius:8px;border:1px solid rgba(127,127,127,.45);background:transparent;color:inherit;font:inherit;cursor:pointer}
.rx-cs button:hover{background:rgba(127,127,127,.14)}.rx-cs button:disabled{opacity:.55;cursor:progress}
.rx-cs .rx-cs-note{font-weight:400;font-size:13px;opacity:.75}
`;

const idFromPath = (p: string): number => {
  const m = p.match(/^\/store\/asset\/(\d{1,20})/) ?? p.match(/^\/dashboard\/creations\/(?:store|catalog|marketplace)\/(\d{1,20})/);
  const n = m ? Number(m[1]) : 0;
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
};

function anchor(): Element | null {
  const get = [...document.querySelectorAll("main button, button")].find((b) => /^Get\b/.test((b.textContent ?? "").trim()) && (b as HTMLElement).offsetParent);
  if (get) return get.parentElement ?? get;
  return document.querySelector("main h1, main h2, h1");
}

let shownFor = 0;
async function mount(id: number) {
  document.querySelectorAll(".rx-cs").forEach((e) => e.remove());
  shownFor = id;
  const d = await rbx<{ AssetTypeId?: number; Name?: string }>(`https://economy.roblox.com/v2/assets/${id}/details`, { ttl: 300_000, retry429: false }).catch(() => null);
  const typeId = Number(d?.AssetTypeId ?? 0);
  if (!typeId || shownFor !== id) return;
  const name = String(d?.Name ?? `asset-${id}`);
  let at: Element | null = null;
  for (let i = 0; i < 40 && !(at = anchor()); i++) await new Promise((r) => setTimeout(r, 250));
  if (!at || shownFor !== id || document.querySelector(".rx-cs")) return;
  injectStyle("rx-createstore", CSS);
  const note = h("span", { class: "rx-cs-note", role: "status", "aria-live": "polite" });
  const btn = (label: string, title: string, run: () => Promise<string | void>) => {
    const b = h("button", { type: "button", title }, icon("arrow-down", 16), label) as HTMLButtonElement;
    b.addEventListener("click", async () => {
      b.disabled = true; note.textContent = "";
      try { const r = await run(); if (r) note.textContent = r; }
      catch (e) { note.textContent = e instanceof Error && e.message === "none" ? "This asset has no image inside it." : assetFileMessage(e); }
      finally { b.disabled = false; }
    });
    return b;
  };
  const k = fileKind(typeId);
  const main = primaryLabel(k);
  const box = h("div", { class: "rx-cs", "data-rx": "create-download" },
    btn(main.label === "Download" ? "Download" : `Download ${main.label.toLowerCase()}`, main.title, async () => `Saved as .${await primaryDownload(id, name, typeId)}`));
  if (k === "textured") box.append(btn("Texture", "Save the texture image(s) this asset uses", async () => {
    const { textures } = await refsOfAsset(id);
    if (!textures.length) return "No texture in this file.";
    for (const [i, x] of textures.entries()) await saveAsset(x, `${name} texture${textures.length > 1 ? ` ${i + 1}` : ""}`);
    return `Saved ${textures.length} texture${textures.length > 1 ? "s" : ""}`;
  }));
  box.append(note);
  at.after(box);
}

loadSettings().then((s) => {
  if (s["item.assetTools"] !== true) return;
  let last = "";
  const check = () => {
    if (location.pathname === last) return;
    last = location.pathname;
    const id = idFromPath(location.pathname);
    if (id) void mount(id); else { shownFor = 0; document.querySelectorAll(".rx-cs").forEach((e) => e.remove()); }
  };
  check();
  setInterval(check, 700); // SPA route changes; a string compare every 0.7 s
});
