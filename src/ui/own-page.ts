import { setting, settingsReady, watchSettings } from "../core";
import type { OwnPage } from "./api";
import { onColor } from "./color";
import { CORNERS } from "./corners";
import { setReduced } from "./motion/engine";

// Roblox's stylesheet, which brings Builder Sans, is not on our own pages. The font's licence does not let us ship it (CREDITS.md), so: the
// installed one, else the file Roblox's own pages load. By fetch, because a font address in CSS tells that server the extension's id.
const FILES = "https://cdn.foundation.roblox.com/current/fonts/builder-sans/BuilderSans-";
const face = (weight: string, name: string) => {
  const load = (from: string | ArrayBuffer) => new FontFace("Builder Sans", from, { weight }).load();
  return load(`local("Builder Sans ${name}")`).catch(async () => { const r = await fetch(`${FILES}${name}.woff2`, { credentials: "omit", cache: "force-cache" }); return r.ok ? load(await r.arrayBuffer()) : Promise.reject(new Error("no font")); });
};
/** All weights at once, so the text changes one time at most. Offline it stays the next font of --rx-font. */
const font = () => Promise.all([face("400", "Regular"), face("500", "Medium"), face("600", "SemiBold"), face("700", "Bold")]).then((all) => all.forEach((f) => document.fonts.add(f)), () => {});

/** The user's accent, corners and "less motion", as on Roblox. */
const look = () => {
  const a = setting("theme.accent"), on = setting("theme.accentOn") && /^#[0-9a-f]{6}$/i.test(a), r = CORNERS[setting("theme.roundness")] ?? null, st = document.body.style;
  st.setProperty("--rx-accent", on ? a : null); st.setProperty("--rx-accent-on", on ? onColor(a) : null); // null takes it away
  st.setProperty("--rx-radius", r); st.setProperty("--rx-r1", r && `min(6px,${r})`); st.setProperty("--rx-r2", r);
  setReduced(setting("perf.reduceMotion"));
};

export const ownPage: OwnPage = (mode) => {
  const dark = matchMedia("(prefers-color-scheme: dark)");
  const draw = () => { const d = mode ? mode === "dark" : dark.matches; document.body.classList.toggle("dark-theme", d); document.body.classList.toggle("light-theme", !d); };
  dark.addEventListener("change", draw);
  draw();
  void font();
  watchSettings(look);
  const start = () => { settingsReady().then(look, () => { setTimeout(start, 2000); }); }; // unreadable: the plain look until it can be read
  start();
  return (next) => { mode = next; draw(); };
};
