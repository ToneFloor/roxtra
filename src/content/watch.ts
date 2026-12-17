// "Watch this item" on catalog and bundle pages (Item notifier, setting `notify.items`, default OFF). It is the Watch row of the
// ROXTRA item block (shared/itemblock.ts).
// This bundle only edits the local watch list (rx.nt.items, stored per Roblox account: the key carries the signed-in user id);
// the background worker does the polling, one batched request per 10 minutes for all watched items. Nothing is requested
// from Roblox by this page script (the viewer id comes from the page's own meta tag when it has one, else one cached call).
// Logged out: there is no account to attach a watch list to, so the button is not shown.
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { blockRow, injectBlockStyle, removeRow } from "../shared/itemblock";
import { K_ITEMS, MAX_ITEMS, addWatch, cleanWatches, migrateNotify, removeWatch, type ItemType, type Watch } from "../shared/notify";
import { viewerId } from "../shared/session";
import { readScoped, writeScoped } from "../shared/userScope";

const m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(catalog|bundles)\/(\d+)/i.exec(location.pathname);
const id = m ? Number(m[2]) : 0;
const type: ItemType = m?.[1] === "bundles" ? "Bundle" : "Asset";
const BOX = "rx-watch";

const CSS = `
#rx-watch{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:13px;color:var(--rx-text)}
#rx-watch button{cursor:pointer;font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);padding:5px 12px}
#rx-watch button.rx-on{background:var(--rx-primary);border-color:transparent;color:var(--rx-on-primary)}
#rx-watch input{width:96px;font:inherit;color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r1);padding:4px 6px}
#rx-watch .rx-note{color:var(--rx-text-muted)}
`;

let uid: number | null = null;
const read = async (): Promise<Watch[]> => cleanWatches((await readScoped(chrome.storage.local, uid, [K_ITEMS]))?.[K_ITEMS]);
const write = async (list: Watch[]) => { await writeScoped(chrome.storage.local, uid, { [K_ITEMS]: list }); };
const itemName = () => (document.querySelector(".item-details-name-row h1, .item-name-container h1, h1")?.textContent ?? "").trim() || document.title.replace(/\s*-\s*Roblox.*$/i, "").trim();

async function draw(box: HTMLElement) {
  const list = await read();
  const mine = list.find((w) => w.id === id && w.type === type);
  const note = h("span", { class: "rx-note", role: "status" });
  if (!mine) {
    box.replaceChildren(
      h("button", { id: "rx-watch-btn", title: "Get a notification when the price drops, it comes back on sale, or a new lowest resale appears", onclick: async () => {
        const cur = await read();
        const r = addWatch(cur, { id, type, name: itemName(), target: null }, Date.now());
        if (!r.ok) { note.textContent = r.reason === "full" ? `You are watching ${MAX_ITEMS} items already. Remove one on the Activity page.` : "Could not watch this item."; return; }
        await write(r.list); await draw(box);
      } }, "Watch this item"),
      note);
    return;
  }
  const input = h("input", { type: "number", min: "0", step: "1", placeholder: "any drop", value: mine.target === null ? "" : String(mine.target), "aria-label": "Alert at or below this price" });
  box.replaceChildren(
    h("button", { id: "rx-watch-btn", class: "rx-on", title: "Stop watching", onclick: async () => { await write(removeWatch(await read(), id, type)); await draw(box); } }, "Watching (stop)"),
    h("label", null, "Alert at or below R$ ", input),
    h("button", { id: "rx-watch-save", onclick: async () => {
      const v = input.value.trim() === "" ? null : Number(input.value);
      if (!input.validity.valid || (v !== null && !Number.isSafeInteger(v))) {
        note.textContent = "Enter a whole number of Robux from 0, or leave blank for any drop.";
        input.focus();
        return;
      }
      const next = (await read()).map(w => w.id === id && w.type === type ? { ...w, target: v } : w);
      await write(next); note.textContent = "Saved";
    } }, "Save"),
    note);
}

let enabled = false;
async function mount() {
  if (document.getElementById(BOX)) return;
  uid = await viewerId();
  if (!uid) return; // logged out: no account, nothing to save per account
  await migrateNotify(chrome.storage.local, uid);
  if (document.getElementById(BOX)) return;
  injectStyle("rx-watch-style", CSS);
  injectBlockStyle();
  const body = await blockRow("watch", "Watch", 40);
  if (!enabled) { removeRow("watch"); return; }
  if (!body || document.getElementById(BOX)) return;
  const box = h("div", { id: BOX });
  body.append(box);
  await draw(box);
}

if (id) {
  const sync = (s: Record<string, unknown>) => {
    const next = s["notify.items"] === true;
    if (next === enabled) return;
    enabled = next;
    if (enabled) void mount(); else removeRow("watch");
  };
  loadSettings().then(sync);
  watchSettings(sync);
}
