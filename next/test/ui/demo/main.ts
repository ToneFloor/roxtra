import * as kit from "../../../src/ui/index";
import { contrast } from "../../../src/ui/dialog";
import { floating } from "../../../src/ui/float";
import { running } from "../../../src/ui/motion/engine";
import { kitchen } from "./kitchen";
import { accounts, servers, settings } from "./mocks";
import { HOSTILE, THEMES, wear, type Theme } from "./themes";

const q = new URLSearchParams(location.search), theme = (q.get("theme") ?? "dark") as Theme;
wear(THEMES.includes(theme) ? theme : "dark");
if (q.has("still")) kit.setReduced(true);
if (q.has("hostile")) { const s = document.createElement("style"); s.textContent = HOSTILE; document.head.append(s); }
const host = document.createElement("div");
document.body.append(host);
const view = q.get("view") ?? "";
if (view !== "blank") ({ settings, servers, accounts }[view] ?? kitchen)(host);
Object.assign(window, { kit, inner: { contrast, floating, running } }); // for kit-check.mjs
document.documentElement.dataset.ready = "1";
