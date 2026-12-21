// /charts and /discover: their features in ONE content script (document_idle). Import order = the old manifest order.
import "../buyhelpers";
import "../discover";
import "../tileHover";
import "../quickplay";
import { lazyWhen } from "./lazy";
// Discovery Roulette banner + Simple Charts (content/roulette-ui.js, src/content/roulette.ts): loaded only while one of them is on.
lazyWhen("content/roulette-ui.js", (s) => s["discover.roulette"] === true || s["discover.simple"] === true, true);
lazyWhen("content/privatequick-ui.js", (s) => !!s["discover.quickPlay"] && !!s["discover.quickPlayPrivate"], true); // private servers beside Quick Play (quickPlayPrivate.ts)
