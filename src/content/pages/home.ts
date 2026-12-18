// /home: the Home features in ONE content script (document_idle). Import order = the old manifest order.
import "../buyhelpers";
import "../btrHome";
import "../home";
import "../tileHover";
import "../quickplay";
import { lazyWhen } from "./lazy";

// Retro greeting (off by default): the box and its messages are lazy modules (content/motd-ui.js, content/motd-data.js).
lazyWhen("content/motd-ui.js", (s) => s["home.greeting"] === true, true);
