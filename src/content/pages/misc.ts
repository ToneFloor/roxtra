// /my/messages and /private-server/*: their views are ES modules imported only while their setting is on.
// (An optional language prefix like /de/ is allowed; "/my" itself looks like one, so the prefix is matched inside each pattern.)
import { lazyWhen } from "./lazy";

const p = location.pathname;
if (/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/my\/messages\/?$/i.test(p)) lazyWhen("content/messages-ui.js", (s) => s["messages.view"] !== false, true);
else if (/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/private-server\/configure(?:\/\d+)?\/?$/i.test(p)) lazyWhen("content/privateserver-ui.js", (s) => s["servers.privatePage"] !== false, true);
