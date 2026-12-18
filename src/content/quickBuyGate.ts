// Always-loaded half of Quick buy on Marketplace cards (/catalog): ONE delegated pointerover + focusin listener when the setting is on
// at page load (quickBuy.ts watches it after that). Kept tiny for the catalog byte budget. Nothing is built, imported or requested at
// load; the first card hover while signed in imports quickBuy.ts (content/quickbuy-ui.js), which handles that card and always asks
// before buying.
import { loadSettings } from "../shared/settingsCore";

const enter = (e: Event) => {
  const card = (e.target as Element).closest?.(".catalog-item-container");
  if (card && (e as PointerEvent).pointerType !== "touch" && document.querySelector('meta[name="user-data"]'))
    import(chrome.runtime.getURL("content/quickbuy-ui.js")).then((m: typeof import("./quickBuy")) => m.show(card as HTMLElement), String);
};
void loadSettings().then((s) => { if (s["catalog.quickBuy"]) for (const t of ["pointerover", "focusin"]) document.addEventListener(t, enter, { passive: true }); });
