// "Watch this item" on catalog and bundle pages (Item notifier, setting `notify.items`, default OFF).
// This bundle only edits the local watch list (rx.nt.items); the background worker does the polling, one batched
// request per 10 minutes for all watched items. Nothing is requested from Roblox by this page script.
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { K_ITEMS, MAX_ITEMS, addWatch, cleanWatches, removeWatch, type ItemType, type Watch } from "../shared/notify";

const m = /^\/(catalog|bundles)\/(\d+)/.exec(location.pathname);
const id = m ? Number(m[2]) : 0;
const type: ItemType = m?.[1] === "bundles" ? "Bundle" : "Asset";
const BOX = "rx-watch";

const CSS = `
#rx-watch{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0;font-size:13px;color:var(--color-content-default,inherit)}
#rx-watch button{cursor:pointer;font:600 13px system-ui,sans-serif;color:inherit;background:var(--color-surface-200,#fff);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:8px;padding:5px 12px}
#rx-watch button.rx-on{background:var(--color-selection-start,#335fff);border-color:transparent;color:#fff}
#rx-watch input{width:96px;font:inherit;color:inherit;background:var(--color-surface-200,#fff);border:1px solid var(--color-common-heavy-divider,rgba(128,128,128,.4));border-radius:6px;padding:4px 6px}
#rx-watch .rx-note{opacity:.7}
`;

const read = async (): Promise<Watch[]> => cleanWatches((await chrome.storage.local.get(K_ITEMS))[K_ITEMS]);
const write = (list: Watch[]) => chrome.storage.local.set({ [K_ITEMS]: list });
const itemName = () => (document.querySelector(".item-details-name-row h1, .item-name-container h1, h1")?.textContent ?? "").trim() || document.title.replace(/\s*-\s*Roblox.*$/i, "").trim();

async function draw(box: HTMLElement) {
  const list = await read();
  const mine = list.find((w) => w.id === id && w.type === type);
  const note = h("span", { class: "rx-note" });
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
      const next = (await read()).map((w) => (w.id === id && w.type === type ? { ...w, target: v !== null && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null } : w));
      await write(next); note.textContent = "Saved";
    } }, "Save"),
    note);
}

async function mount() {
  if (document.getElementById(BOX)) return;
  injectStyle("rx-watch-style", CSS);
  const title = await waitFor<HTMLElement>(".item-details-name-row, .item-name-container, h1", 15000);
  if (!title || document.getElementById(BOX)) return;
  const box = h("div", { id: BOX });
  title.insertAdjacentElement("afterend", box);
  await draw(box);
}

function unmount() { document.getElementById(BOX)?.remove(); }

if (id) {
  loadSettings().then((s) => { if (s["notify.items"] === true) void mount(); });
  watchSettings((s) => { if (s["notify.items"] === true) void mount(); else unmount(); });
}
