// The theme pack while one is worn. Loaded then only: page.feature.ts did the one thing that can't wait, the first switch of Roblox's mode.
import { report, type Ctx } from "../../../core";
import { sheet } from "../sheet";
import { isCurrent } from "./stored";

export type Pack = { css?: unknown; mode?: unknown } | undefined;

/** `was`: Roblox's own mode when the page file has switched it already, else "". Gives back what to call with the pack worn now, or with nothing. */
export function start(ctx: Ctx, was: string): (p: Pack) => void {
  const put = sheet(ctx, "roxtra-pack");
  // The early script's element stays when it says the same and stands before the user's own CSS: a new one would decode its pictures again
  let early = document.querySelectorAll("#roxtra-pack,#roxtra-custom")[0] ?? null, checked = false;
  if (early?.id !== "roxtra-pack") early = null;
  ctx.undo(() => early?.remove());

  let mode = "", body: HTMLElement | null = null, ours = was && (was === "dark" ? "light" : "dark"), flips = 0;
  /** A pack made for one mode also switches Roblox's own mode class, so its pictures match. Taking the pack away puts it back.
   *  Some pages write their class again after they start: then it is switched again, but never in an endless fight. */
  const flip = () => {
    if (!body) return;
    const { classList } = body, now = /(?:^|\s)(dark|light)-theme(?!\S)/.exec(classList.value)?.[1];
    if (!now) return;
    if (mode && now !== ours) was = now; // Roblox's own choice, also a newer one
    const want = mode || was || now;
    if (!mode) was = "";
    ours = mode;
    if (want !== now && (!mode || flips++ < 20)) classList.replace(`${now}-theme`, `${want}-theme`);
  };
  const again = new MutationObserver(flip);
  ctx.undo(() => again.disconnect());
  const follow = () => {
    again.disconnect(); flips = 0;
    flip();
    if (mode && body) again.observe(body, { attributes: true, attributeFilter: ["class"] }); // this one element, and only while such a pack is worn
  };
  const wear = (p: Pack) => {
    if (ctx.signal.aborted) return;
    const css = typeof p?.css === "string" ? p.css : "";
    if (!css || early?.textContent !== css) { early = null; put(css); }
    mode = ["light", "dark"].includes(p?.mode as string) ? p?.mode as string : "";
    follow();
    if (checked || !css) return;
    checked = true;
    if (!isCurrent(css)) import("./store").then((m) => m.renew()).catch((e) => report("theme pack", e)); // made by an older ROXTRA. Until then the old CSS stays
  };
  let first = true;
  return (p) => {
    wear(p);
    if (first) { first = false; ctx.each("body", (el) => { body = el; follow(); }); }
  };
}
