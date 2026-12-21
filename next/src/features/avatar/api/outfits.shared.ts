// Saving outfits, for every tool that offers it. Each asks or was asked for by name, reads what you wear fresh, and says how it ended.
import { h } from "../../../core";
import { confirm } from "../../../ui/window.shared";
import { describeDiff, diffLooks, type OutfitRef } from "./avatar.shared";
import { checkOutfitName, createOutfitStep, getOutfit, overwriteOutfitStep, preview, send, viewer } from "./avatar.shared";
import type { Life } from "../net";

export type Saved = { ok: boolean; /** "": the user said no. */ text: string };
const LOGIN = "Sign in to Roblox first.";
export { checkOutfitName };

/** What you wear now as a new outfit called `name`. From the press on Save. */
export async function saveOutfit(life: Life, name: string): Promise<Saved> {
  const me = viewer(), text = name.trim(), wrong = checkOutfitName(text);
  if (!me || wrong) return { ok: false, text: wrong ?? LOGIN };
  const r = await send(life, me, async () => { const p = await preview(life, (c) => c); return "error" in p ? p : createOutfitStep(text, p.cur); });
  return r.state === "done" ? { ok: true, text: `Saved "${text}". Open Avatars again to see it.` }
    : { ok: false, text: r.state === "unknown" ? "Roblox did not answer, so the outfit may be saved. Look in Avatars before you try again." : r.why };
}
/** Asks, then puts what you wear now into an outfit you already have. What was agreed to is what is sent. */
export async function replaceOutfit(life: Life, o: OutfitRef): Promise<Saved> {
  const me = viewer();
  if (!me) return { ok: false, text: LOGIN };
  const [now, old] = await Promise.all([preview(life, (c) => c), getOutfit(life, o.id, true).catch(() => null)]);
  if ("error" in now) return { ok: false, text: now.error };
  const d = old && diffLooks(old.look, now.cur);
  if (d?.noop) return { ok: true, text: `"${o.name}" already is what you wear.` };
  if (!await confirm({ title: `Replace "${o.name}"?`, confirm: "Replace", danger: true, body: h("div", null, h("p", null, "What you wear now takes its place. What was saved in this outfit is gone."),
    d ? h("ul", null, describeDiff(d, { add: "Added to the outfit", remove: "Gone from the outfit" }).map((l) => h("li", null, l))) : h("p", null, "What is in it now could not be loaded.")) })) return { ok: false, text: "" };
  const r = await send(life, me, async () => {
    const p = await preview(life, (c) => c);
    if ("error" in p) return p;
    return diffLooks(now.cur, p.cur).noop ? overwriteOutfitStep(o.id, o.name, p.cur) : { error: "You changed your avatar in the meantime. Nothing was saved. Try again." };
  });
  return r.state === "done" ? { ok: true, text: `"${o.name}" is now what you wear.` } : { ok: false, text: r.state === "unknown" ? "Roblox did not answer, so the outfit may be replaced. Look at it before you try again." : r.why };
}
