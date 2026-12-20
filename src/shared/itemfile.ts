// The File row of the ROXTRA item block: Download, Content, Explorer and (on your own items) Versions.
// Moved from content/btrextras.ts. The file is fetched only on a click, read on this computer, never changed or uploaded; the Explorer
// window and the model parser are a separate module (content/explorer-ui.js) imported on the first click.
import { h } from "./dom";
import { icon } from "./icons";
import { ApiError, rbx } from "./api";
import { assetFileMessage, fetchAssetBytes, isXmlModel, saveBytes } from "./assetfile";
import { fileName, isModelType, parseVersions, type Version } from "./itemextras";
import { fileKind, pickRefs, primaryLabel, refsInXml, safeName, sniffExt, type Ref } from "./assetkind";

export const FILE_CSS = `
.rx-bx-files{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.rx-bx-btn{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:var(--rx-text-strong);font:600 12px/1 var(--rx-font);cursor:pointer}
.rx-bx-btn:hover{background:var(--rx-hover)}.rx-bx-btn:disabled{opacity:.55;cursor:default}
.rx-bx-note{display:block;margin-top:4px;color:var(--rx-text-muted);font-size:12px}
.rx-bx-vers{margin-top:8px;display:grid;gap:4px;max-height:220px;overflow:auto;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-bx-ver{display:flex;align-items:center;gap:8px;padding:4px 8px;border-radius:var(--rx-r1);background:var(--rx-surface-2);font-size:13px}
.rx-bx-ver span{flex:1;color:var(--rx-text-muted)}.rx-bx-ver b{color:var(--rx-text-strong);min-width:42px}
.rx-hdr-tools{display:inline-flex;gap:2px;align-items:center;margin-right:4px;flex:none}
.rx-hdr-tools button{display:inline-flex;align-items:center;justify-content:center;width:34px;height:34px;padding:0;border:0;border-radius:var(--rx-r2);background:transparent;color:var(--rx-text-strong);cursor:pointer;transition:background var(--rx-dur-1) var(--rx-ease)}
.rx-hdr-tools button:hover{background:var(--rx-hover)}.rx-hdr-tools button:disabled{opacity:.5;cursor:progress}
.item-name-container>.right:has(.rx-hdr-tools){display:flex!important;flex-direction:row!important;flex-wrap:nowrap!important;align-items:center;width:auto!important;max-width:none!important}
.rx-bx-vers[hidden],.rx-bx-vers[hidden]+.rx-bx-btn,.rx-bx-btn[hidden]{display:none!important}
`;
export const dateText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
export const fullDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });

type WinOpts = { id: number; name: string; mode: "explorer" | "content"; version?: number };
type ExplorerMod = { openAssetWindow: (o: WinOpts) => Promise<void>; refsOf: (b: Uint8Array) => Ref[] };
let explorerMod: Promise<ExplorerMod> | null = null;
function openWindow(o: WinOpts): Promise<void> {
  return loadExplorer().then((m) => m.openAssetWindow(o));
}

const loadExplorer = (): Promise<ExplorerMod> => {
  const p: Promise<ExplorerMod> = explorerMod ?? (import(/* @vite-ignore */ chrome.runtime.getURL("content/explorer-ui.js")) as Promise<ExplorerMod>)
    .catch((e: unknown) => { explorerMod = null; throw e; });
  explorerMod = p;
  return p;
};

/** Save any asset with the extension its bytes say it has (.png, .mp3, .ogg, .mesh, .rbxm...). */
export async function saveAsset(id: number, name: string): Promise<string> {
  const bytes = await fetchAssetBytes(id);
  const ext = sniffExt(bytes);
  saveBytes(bytes, safeName(name, id, ext));
  return ext;
}

/** Texture / template and mesh ids inside a model file (clothing, decals, hats, gear...). XML files are read without the parser. */
export async function refsOfAsset(id: number, small = false): Promise<{ textures: number[]; meshes: number[]; icons: number[] }> {
  const bytes = await fetchAssetBytes(id);
  // clothing / decal XML is tiny and flat: read it without the parser; everything else needs paths (mesh texture vs Tool icon)
  const refs = small && isXmlModel(bytes) ? refsInXml(new TextDecoder().decode(bytes)) : (await loadExplorer()).refsOf(bytes);
  return pickRefs(refs);
}

/** The one-click download for this kind: the template of clothing, the image of a decal, the file itself for audio/images/meshes. */
export async function primaryDownload(id: number, name: string, typeId: number): Promise<string> {
  const k = fileKind(typeId);
  if (k === "clothing" || k === "decal") {
    const { textures } = await refsOfAsset(id, true);
    if (!textures.length) throw new Error("none");
    return saveAsset(textures[0], `${name} ${k === "clothing" ? "template" : "image"}`);
  }
  if (k === "audio" || k === "image" || k === "mesh" || k === "video") return saveAsset(id, name);
  const bytes = await fetchAssetBytes(id);
  saveBytes(bytes, fileName(name, id, isXmlModel(bytes)));
  return isXmlModel(bytes) ? "rbxmx" : "rbxm";
}

const doneText = (ext: string) => `Saved as .${ext}`;
const noneText = "This item has no image inside it.";

export function filesRow(id: number, name: string, typeId: number, versionsFor: number | null): HTMLElement {
  const note = h("span", { class: "rx-bx-note", role: "status", "aria-live": "polite" });
  const btn = (label: string, ic: Parameters<typeof icon>[0], title: string, run: (b: HTMLButtonElement) => Promise<void>) => {
    const b = h("button", { type: "button", class: "rx-bx-btn", title }, icon(ic, 14), label) as HTMLButtonElement;
    b.addEventListener("click", async () => {
      b.disabled = true; note.textContent = "";
      try { await run(b); } catch (e) { note.textContent = e instanceof Error && e.message === "window" ? "Couldn't open the window. Reload the page and try again." : assetFileMessage(e); }
      finally { b.disabled = false; }
    });
    return b;
  };
  const box = h("div", { class: "rx-bx-files" });
  const kind = fileKind(typeId);
  const main = primaryLabel(kind);
  box.append(btn(main.label, "arrow-down", main.title, async () => {
    try { note.textContent = doneText(await primaryDownload(id, name, typeId)); }
    catch (e) { if (e instanceof Error && e.message === "none") { note.textContent = noneText; return; } throw e; }
  }));
  if (kind === "clothing" || kind === "decal") {
    box.append(btn("File", "arrow-down", "Save this item's file (.rbxm) to open in Roblox Studio", async () => {
      const bytes = await fetchAssetBytes(id);
      saveBytes(bytes, fileName(name, id, isXmlModel(bytes)));
    }));
  }
  if (kind === "textured") {
    const part = (which: "textures" | "meshes", label: string, title: string) => btn(label, "arrow-down", title, async () => {
      const r = await refsOfAsset(id);
      const ids = r[which];
      const word = which === "textures" ? "texture" : "mesh";
      if (!ids.length && !(which === "textures" && r.icons.length)) { note.textContent = `No ${word} in this item's file.`; return; }
      for (const [i, x] of ids.entries()) await saveAsset(x, `${name} ${word}${ids.length > 1 ? ` ${i + 1}` : ""}`);
      if (which === "textures") for (const x of r.icons) await saveAsset(x, `${name} icon`); // a gear's backpack icon, named as such
      const icon = which === "textures" && r.icons.length ? `${ids.length ? " + " : ""}the backpack icon` : "";
      note.textContent = `Saved ${ids.length ? `${ids.length} ${word}${ids.length > 1 ? (which === "textures" ? "s" : "es") : ""}` : ""}${icon}`;
    });
    box.append(part("textures", "Texture", "Save the texture image(s) this item uses"), part("meshes", "Mesh", "Save the mesh file(s) this item uses"));
  }
  if (isModelType(typeId)) {
    const open = (mode: "explorer" | "content") => async () => { await openWindow({ id, name, mode }).catch((e) => { throw e instanceof Error && /import|module|fetch/i.test(e.message) ? new Error("window") : e; }); };
    box.append(btn("Content", "external", "Images, meshes and other assets this item uses", open("content")),
      btn("Explorer", "layout", "See what is inside this item's file", open("explorer")));
  }
  const wrap = h("div", null, box);
  if (versionsFor) {
    const list = h("div", { class: "rx-bx-vers", hidden: true });
    let cursor = "", loaded = false;
    const more = h("button", { type: "button", class: "rx-bx-btn", hidden: true }, "Load more");
    const load = async () => {
      const r = await rbx<unknown>(`https://develop.roblox.com/v1/assets/${id}/saved-versions?limit=25&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { private: true, ttl: 60_000, retry429: false })
        .catch((e) => { throw e instanceof ApiError && (e.status === 401 || e.status === 403) ? new Error("noaccess") : e; });
      const { list: vs, next } = parseVersions(r);
      list.append(...vs.map((v: Version) => h("div", { class: "rx-bx-ver" }, h("b", null, `v${v.n}`), h("span", { title: v.created ? fullDate(v.created) : "" }, v.created ? dateText(v.created) : ""),
        h("button", { type: "button", class: "rx-bx-btn", title: `Save version ${v.n}`, onclick: async (e: Event) => {
          const b = e.currentTarget as HTMLButtonElement; b.disabled = true; note.textContent = "";
          try { const bytes = await fetchAssetBytes(id, v.n); saveBytes(bytes, fileName(`${name} v${v.n}`, id, isXmlModel(bytes))); } catch (err) { note.textContent = assetFileMessage(err); } finally { b.disabled = false; }
        } }, icon("arrow-down", 14), "Save"))));
      if (!vs.length && !list.children.length) list.append(h("div", { class: "rx-bx-ver" }, h("span", null, "No saved versions.")));
      cursor = next ?? ""; more.hidden = !cursor;
    };
    more.addEventListener("click", () => { more.disabled = true; load().catch(() => { note.textContent = "Couldn't load more versions."; }).finally(() => { more.disabled = false; }); });
    box.append(btn("Versions", "history", "Every saved version of this asset (yours only)", async (b) => {
      if (!loaded) {
        try { await load(); loaded = true; }
        catch (e) { note.textContent = e instanceof Error && e.message === "noaccess" ? "Only people who can edit this asset can see its versions." : "Couldn't load the versions."; return; }
      }
      list.hidden = !list.hidden;
      b.setAttribute("aria-expanded", String(!list.hidden));
    }));
    wrap.append(list, more);
  }
  wrap.append(note);
  return wrap;
}


/** Small icon buttons next to the cart (top right of the item page): the main download for this kind and the Explorer. */
export function headerTools(id: number, name: string, typeId: number, say: (t: string) => void): HTMLElement {
  const k = fileKind(typeId);
  const main = primaryLabel(k);
  const b = (ic: Parameters<typeof icon>[0], title: string, run: () => Promise<void>) => {
    const el = h("button", { type: "button", title, "aria-label": title }, icon(ic, 18)) as HTMLButtonElement;
    el.addEventListener("click", async () => {
      el.disabled = true;
      try { await run(); } catch (e) { say(e instanceof Error && e.message === "none" ? noneText : assetFileMessage(e)); } finally { el.disabled = false; }
    });
    return el;
  };
  const box = h("div", { class: "rx-hdr-tools", "data-rx": "file-tools" },
    b("arrow-down", main.label === "Download" ? main.title : `${main.label}: ${main.title.replace(/^Save /, "save ")}`, async () => say(doneText(await primaryDownload(id, name, typeId)))));
  if (isModelType(typeId)) box.append(b("layout", "Explorer: see what is inside this item's file", () => openWindow({ id, name, mode: "explorer" })));
  return box;
}
