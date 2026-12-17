// The File row of the ROXTRA item block: Download, Content, Explorer and (on your own items) Versions.
// Moved from content/btrextras.ts. The file is fetched only on a click, read on this computer, never changed or uploaded; the Explorer
// window and the model parser are a separate module (content/explorer-ui.js) imported on the first click.
import { h } from "./dom";
import { icon } from "./icons";
import { ApiError, rbx } from "./api";
import { assetFileMessage, fetchAssetBytes, isXmlModel, saveBytes } from "./assetfile";
import { fileName, isModelType, parseVersions, type Version } from "./itemextras";

export const FILE_CSS = `
.rx-bx-files{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.rx-bx-btn{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:var(--rx-text-strong);font:600 12px/1 var(--rx-font);cursor:pointer}
.rx-bx-btn:hover{background:var(--rx-hover)}.rx-bx-btn:disabled{opacity:.55;cursor:default}
.rx-bx-note{display:block;margin-top:4px;color:var(--rx-text-muted);font-size:12px}
.rx-bx-vers{margin-top:8px;display:grid;gap:4px;max-height:220px;overflow:auto;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-bx-ver{display:flex;align-items:center;gap:8px;padding:4px 8px;border-radius:var(--rx-r1);background:var(--rx-surface-2);font-size:13px}
.rx-bx-ver span{flex:1;color:var(--rx-text-muted)}.rx-bx-ver b{color:var(--rx-text-strong);min-width:42px}
.rx-bx-vers[hidden],.rx-bx-vers[hidden]+.rx-bx-btn,.rx-bx-btn[hidden]{display:none!important}
`;
export const dateText = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
export const fullDate = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "full", timeStyle: "short" });

type WinOpts = { id: number; name: string; mode: "explorer" | "content"; version?: number };
type ExplorerMod = { openAssetWindow: (o: WinOpts) => Promise<void> };
let explorerMod: Promise<ExplorerMod> | null = null;
function openWindow(o: WinOpts): Promise<void> {
  const p: Promise<ExplorerMod> = explorerMod ?? (import(/* @vite-ignore */ chrome.runtime.getURL("content/explorer-ui.js")) as Promise<ExplorerMod>)
    .catch((e: unknown) => { explorerMod = null; throw e; });
  explorerMod = p;
  return p.then((m) => m.openAssetWindow(o));
}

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
  box.append(btn("Download", "arrow-down", "Save this item's file (.rbxm) to open in Roblox Studio", async () => {
    const bytes = await fetchAssetBytes(id);
    saveBytes(bytes, fileName(name, id, isXmlModel(bytes)));
  }));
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

