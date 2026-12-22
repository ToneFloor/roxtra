// The rows this area adds to the Communities list: folders and "New folder". Everything Roblox drew stays Roblox's.
import { h, type Ctx } from "../../core";
import { icon, real } from "../../ui";
import { iMore, iPlus, iRight } from "../../ui/icons";
import { MAX_NAME, type Folder } from "./folders";

export const FOLDER_CSS = `.rx-gx-folder,.rx-gx-add{align-items:center;user-select:none}
.rx-gx-open{display:flex;flex:1;align-items:center;gap:8px;min-width:0;min-height:32px;padding:0;border:0;background:none;color:inherit;font:inherit;text-align:start;cursor:pointer}
.rx-gx-open:focus-visible,.rx-gx-more:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px;border-radius:var(--rx-r1)}
.rx-gx-fname{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}.rx-gx-add .rx-gx-fname{font-weight:400}
.rx-gx-open>svg{transition:rotate var(--rx-dur-3) var(--rx-ease)}.rx-gx-open[aria-expanded=true]>svg{rotate:90deg}
.rx-gx-more{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:0;border-radius:50%;background:none;color:inherit;cursor:pointer;opacity:.6}.rx-gx-more:hover{opacity:1}
.rx-gx-edit{flex:1;min-width:0;height:32px;padding:0 8px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-surface-0);color:var(--rx-text-strong);font:inherit}
[data-rx-drop=before]{box-shadow:inset 0 2px 0 var(--rx-emph)}[data-rx-drop=after]{box-shadow:inset 0 -2px 0 var(--rx-emph)}[data-rx-drop=into]{box-shadow:inset 0 0 0 2px var(--rx-emph)}`;

/** A name field in place of the row's button. Enter and leaving keep it, Escape does not. */
function rename(row: HTMLElement, open: HTMLElement, value: string, done: (name: string | null) => void): void {
  if (row.querySelector("input")) return;
  const input = h("input", { type: "text", class: "rx-gx-edit", maxlength: MAX_NAME, value, "aria-label": "Folder name", placeholder: "Folder name" });
  let over = false;
  const end = (keep: boolean, back: boolean) => { if (over) return; over = true; const v = input.value.trim(); input.remove(); open.style.display = ""; if (back) open.focus(); done(keep && v && v !== value ? v : null); };
  input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") end(true, true); else if (e.key === "Escape") end(false, true); });
  input.addEventListener("blur", () => end(true, false));
  open.style.display = "none";
  open.before(input);
  input.focus(); input.select();
}

export type FolderRow = { readonly el: HTMLElement; set(f: Folder, count: number, open: boolean): void; rename(done: (name: string | null) => void): void };
export function folderRow(ctx: Ctx, id: string, press: { toggle(): void; menu(from: HTMLElement): void; rename(name: string): void }): FolderRow {
  const name = h("span", { class: "rx-gx-fname" }), count = h("span", { class: "content-muted text-caption-medium rx-gx-count" });
  const open = h("button", { type: "button", class: "rx-gx-open", title: "Open or close. Double-click the name to rename." }, icon(iRight, 16), name, count), more = h("button", { type: "button", class: "rx-gx-more" }, icon(iMore, 16));
  const el = h("div", { class: "groups-list-item rx-gx-folder", "data-rx-row": "1", "data-rx-folder": id }, open, more);
  const edit = (done: (name: string | null) => void) => rename(el, open, name.textContent ?? "", done);
  ctx.on(open, "click", (e) => { if (real(e)) press.toggle(); });
  ctx.on(open, "dblclick", (e) => { if (e.isTrusted && name.contains(e.target as Node)) edit((v) => { if (v) press.rename(v); }); });
  ctx.on(more, "click", (e) => { if (real(e)) press.menu(more); });
  return { el, rename: edit, set(f, n, shown) {
    if (name.textContent !== f.name) name.textContent = f.name;
    if (count.textContent !== String(n)) count.textContent = String(n);
    open.setAttribute("aria-expanded", String(shown)); more.setAttribute("aria-label", `Folder ${f.name}: more`); el.toggleAttribute("data-open", shown);
  } };
}
export function addRow(ctx: Ctx, add: (name: string) => void): { el: HTMLElement; start(): void } {
  const open = h("button", { type: "button", class: "rx-gx-open" }, icon(iPlus, 16), h("span", { class: "rx-gx-fname" }, "New folder"));
  const el = h("div", { class: "groups-list-item rx-gx-add content-muted", "data-rx-row": "1", "data-rx-add": "1", style: { order: "-1" } }, open); // first, or nobody finds it below 40 communities
  const start = () => rename(el, open, "", (name) => { if (name) add(name); });
  ctx.on(open, "click", (e) => { if (real(e)) start(); });
  return { el, start };
}
