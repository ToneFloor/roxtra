// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:203858-203880 (hover buttons and their switches)
// Always-loaded half of the game tile hover buttons (Home rows, Charts, Discover): ONE delegated pointerover + focusin listener per page.
// Nothing is built, imported or requested at load. The first hover over a game tile imports the overlay (tileButtons.ts, built as
// content/tile-ui.js) and hands it the tile; the module builds its one overlay then and moves it from tile to tile.
// Also here, because it must apply before any hover: tiles of games hidden with the X are hidden by ONE CSS rule (local list only).
// Quick play (quickplay.ts) asks `ownsPlay(card)`: when this overlay shows its own Play on a tile, quick play leaves that tile alone.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { shared } from "../shared/shared";
import { injectStyle } from "../shared/dom";
import { myKey, readMine } from "../shared/userData";
import { HIDDEN_KEY } from "../shared/discover";
import { tileCfg, hiddenTileCss, TILE, THUMB, type TileCfg } from "../shared/tiles";

const thumbOf = (card: Element) => card.querySelector<HTMLElement>(THUMB);

type Mod = typeof import("./tileButtons");
let cfg: TileCfg = tileCfg({});
let mod: Promise<Mod> | null = null;
let hiddenKey: string | null = null;

/** True when the overlay owns Play on this tile (quick play then shows nothing there). */
export const ownsPlay = (card: Element): boolean => cfg.on && cfg.play && !!thumbOf(card);

function over(e: Event) {
  if (!cfg.on || (e as PointerEvent).pointerType === "touch") return;
  const card = (e.target as Element | null)?.closest?.<HTMLElement>(TILE);
  if (!card || (card.hasAttribute("data-rx-tb") && card.contains((e as PointerEvent).relatedTarget as Node | null))) return; // moving inside the same tile
  if ((e.target as Element).closest(".rx-tb")) return;
  if (!thumbOf(card)) return;
  const c = cfg;
  (mod ??= import(/* @vite-ignore */ chrome.runtime.getURL("content/tile-ui.js")) as Promise<Mod>)
    .then((m) => m.show(card, c)).catch((err) => { console.warn("[Roxtra] tile buttons failed to load", err); mod = null; });
}

async function hiddenRule() {
  const st = cfg.hide ? await readMine<{ items?: Record<string, { universeId: number; at?: number }> }>(HIDDEN_KEY).catch(() => undefined) : undefined;
  // the overlay's own + and X replace the small ones Charts draws on each card (discover.ts), so a tile never has two of each
  const legacy = [cfg.playlist && ".rx-dc-addbtn", cfg.hide && ".rx-dc-hidebtn"].filter(Boolean).join(",");
  injectStyle("rx-tb-hidden", (cfg.hide ? hiddenTileCss(Object.values(st?.items ?? {})) : "") + (legacy ? `${legacy}{display:none!important}` : ""));
}

let listening = false;
function apply(s: Settings) {
  cfg = tileCfg(s);
  if (cfg.on && !listening) {
    listening = true;
    document.addEventListener("pointerover", over, { passive: true });
    document.addEventListener("focusin", over, { passive: true });
  } else if (!cfg.on && listening) {
    listening = false;
    document.removeEventListener("pointerover", over);
    document.removeEventListener("focusin", over);
  }
  void mod?.then((m) => m.update(cfg));
  void hiddenRule();
}

void loadSettings().then(async (s) => {
  apply(s);
  hiddenKey = await myKey(HIDDEN_KEY); // this account's key only (null while logged out)
  // rides the tab's one storage listener (settingsCore; live because watchSettings below registered with it)
  shared().settings.others.add((c) => { if (hiddenKey && c[hiddenKey]) void hiddenRule(); });
});
watchSettings(apply);
