// Avatar pictures without the backgrounds and frames players chose. Pictures are asked for by Roblox's own scripts, so this puts a small one
// beside them. Inline: Roblox's security header allows that, and it names no address of ours. It never puts the old functions back, because
// others wrap them too: switched off, it ends with the page.
// Derived from RoValra (GPL-3.0) @4c2206d, https://github.com/NotValra/RoValra: xhr/intercept.js. Modified for ROXTRA.
import { h, type Feature, type Start } from "../../core";
import { plainPictures } from "./thumbs";

export const feature: Feature = { on: { any: ["theme.noThumbBackground", "theme.noProfileFrame"] }, pages: "*", when: "now" };

const WORDS = [["theme.noThumbBackground", "includeBackground"], ["theme.noProfileFrame", "includeProfileFrame"]] as const, gone = new Set<string>();
export const start: Start = (ctx) => {
  const go = () => {
    const drop = WORDS.filter(([id, word]) => ctx.get(id) && !gone.has(word)).map(([, word]) => word);
    if (!drop.length) return;
    for (const word of drop) gone.add(word);
    const s = h("script", null, `(${plainPictures})(${JSON.stringify(drop)})`);
    document.documentElement.append(s); s.remove();
  };
  go();
  ctx.watch(WORDS.map(([id]) => id), go);
};
