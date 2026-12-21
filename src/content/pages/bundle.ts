// /bundles/N: the bundle-page features in ONE content script (document_idle). Import order = the old manifest order.
import "../buyhelpers";
import "../itemextras";
import "../plus";
import "../item3d";
import { lazyWhen } from "./lazy";

lazyWhen("content/watch-ui.js", (s) => s["notify.items"] === true, true);
lazyWhen("content/prevprice-ui.js", (s) => !!s["items.previousPrice"]);
