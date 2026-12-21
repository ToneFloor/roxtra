// /catalog/N (one item): every item-page feature in ONE content script (document_idle). Import order = the old manifest
// order. Off by default: the price / sale watch (notify.items), imported when it is on or turned on.
import "../buyhelpers";
import "../item";
import "../itemextras";
import "../plus";
import "../item3d";
import { lazyWhen } from "./lazy";

lazyWhen("content/watch-ui.js", (s) => s["notify.items"] === true, true);
lazyWhen("content/prevprice-ui.js", (s) => !!s["items.previousPrice"]);
lazyWhen("content/attrs-ui.js", (s) => !!s["item.attributes"]);
