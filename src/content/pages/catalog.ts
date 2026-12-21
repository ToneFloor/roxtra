// /catalog (the list, with or without a query): its features in ONE content script (document_idle). Old manifest order.
import "../itemextras";
import "../plus";
import "../catalogblock";
import "../cardHover";
import "../quickBuyGate"; // Buy button on card hover (lazy content/quickbuy-ui.js, confirm first)
import { lazyWhen } from "./lazy";

lazyWhen("content/prevprice-ui.js", (s) => !!s["items.previousPrice"]);
lazyWhen("content/hero-ui.js", (s) => !!s["catalog.heroUnits"]);
