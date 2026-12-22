// A picture with a grey box of the same size until it is there.
import { h } from "../../core";
import { enter } from "../../ui";

export const PIC = `.pic{display:block;flex:none;overflow:hidden;border-radius:var(--rx-r2);background:var(--rx-surface-3);aspect-ratio:1}.pic.round{border-radius:50%}.pic>img{display:block;width:100%;height:100%;object-fit:cover}`;
/** `src`: the address, or the request for it. No picture: the grey box stays. */
export function pic(src: string | null | Promise<string | null>, size?: number, round = false): HTMLElement {
  const el = h("span", { class: round ? "pic round" : "pic", style: size ? { width: `${size}px`, height: `${size}px` } : {} });
  void Promise.resolve(src).then((url) => {
    if (!url) return;
    const img = h("img", { alt: "", decoding: "async", referrerpolicy: "no-referrer" });
    img.onload = () => { el.append(img); void enter(img, { from: "fade" }); };
    img.src = url;
  }, () => {});
  return el;
}
