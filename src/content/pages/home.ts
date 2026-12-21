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
// Games you develop + Edit in Studio, friends order / pinned row / wheel, Home title and width (RoGold ports): content/homeplus.js (homePlus.ts).
lazyWhen("content/homeplus.js", (s) => !!(s["home.develop"] || s["home.friendsOrder"] || s["home.pinnedRow"] || s["home.friendsWheel"] || s["home.hideTitle"] || s["home.width"]), true);
lazyWhen("content/privatequick-ui.js", (s) => !!s["discover.quickPlay"] && !!s["discover.quickPlayPrivate"], true); // private servers beside Quick Play (quickPlayPrivate.ts)
// status bubble on hovering a friend (statusBubble.ts)
lazyWhen("content/status-ui.js", (s) => !!(s["profile.status"] && s["profile.statusHome"]));
// App-style arrows on the friends row (off by default): content/friendarrows.js.
lazyWhen("content/friendarrows.js", (s) => s["home.friendsArrows"] === true, true);
