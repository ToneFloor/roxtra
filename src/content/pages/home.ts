// /home: the Home features in ONE content script (document_idle). Import order = the old manifest order.
import "../buyhelpers";
import "../btrHome";
import "../home";
import "../tileHover";
import "../quickplay";
import { lazyWhen } from "./lazy";

// Retro greeting (off by default): the box and its messages are lazy modules (content/motd-ui.js, content/motd-data.js).
lazyWhen("content/motd-ui.js", (s) => s["home.greeting"] === true, true);
// Home sections (order, hiding, the event banner) + the "Customize Home" button: content/homelayout.js (homeSections.ts).
// Loaded on every /home visit (the defaults hide the banner and lift Continue/Favorites); a lazy module keeps it out of
// this byte-budgeted bundle. It only acts once Roblox has drawn the friends row, long after this import has finished.
lazyWhen("content/homelayout.js", () => true);
