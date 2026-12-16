// /games/N: every game-page feature in ONE content script (document_idle), so shared modules are bundled once per page.
// Import order = the old manifest order. Off by default: the per-game outfit prompt, imported only when its setting is on.
import "../servers";
import "../gameextras";
import "../buyhelpers";
import "../playtime";
import "../btrBadges";
import "../gamestore";
import { lazyWhen } from "./lazy";

lazyWhen("content/outfitpergame-ui.js", (s) => !!s["avatar.tools"] && !!s["avatar.outfitPerGame"]);
