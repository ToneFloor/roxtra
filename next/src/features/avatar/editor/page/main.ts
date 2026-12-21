// The start of the framed editor. It waits for our own script on /my/avatar to say who it is for; without the right one-time code the worker answers nothing.
import { ownPage } from "../../../../ui/own-page";
import { readHello, type Say } from "../link";
import { life, loadSettings } from "./life";
import { setMe } from "./net";
import { setCode } from "./wire";
import { openEditor } from "./app";

const TOP = "https://www.roblox.com", stop = new AbortController(), theme = new URLSearchParams(location.search).get("t") === "light" ? "light" : "dark";
const paint = ownPage(theme);
const host = (s: Say): void => { if (parent !== window) parent.postMessage(s, TOP); };
let open = false;
addEventListener("message", (e) => {
  if (e.source !== parent || parent === window || e.origin !== TOP) return;
  const m = readHello(e.data);
  if (!m) return;
  if (open) { paint(m.theme); return; }
  open = true;
  setCode(m.token); setMe(m.me); paint(m.theme);
  loadSettings().catch(() => {}).then(() => { openEditor(life(stop.signal), m, host); host({ rxEditor: "ready" }); }).catch((x: unknown) => host({ rxEditor: "fail", why: String(x) }));
});
addEventListener("pagehide", () => stop.abort());
