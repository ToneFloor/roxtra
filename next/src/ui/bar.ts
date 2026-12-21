import type { Handle } from "./api";
import { h } from "./dom";
import { use } from "./style";

// Unknown length: a few short steps that slow down, then it rests. It ends by itself, so a forgotten bar costs nothing.
const CSS = `
.k-bar{height:4px;border-radius:var(--rx-pill);overflow:hidden;background:color-mix(in srgb,var(--bar) 18%,transparent);--bar:var(--rx-emph)}
.k-bar>i{display:block;height:100%;border-radius:inherit;background:var(--bar);translate:-100% 0;transition:translate var(--rx-dur-3) var(--rx-ease)}
.k-bar.k-auto>i{translate:-12% 0;animation:rx-steps var(--rx-steps) var(--rx-ease)}
@keyframes rx-steps{0%{translate:-100% 0}3%,10%{translate:-70% 0}13%,25%{translate:-48% 0}28%,48%{translate:-32% 0}51%,78%{translate:-20% 0}81%,100%{translate:-12% 0}}`;

/** The plain line, without a name: for inside something that already says it is busy. */
export function bar(value: number | null): Handle<{ value: number | null }> {
  use(CSS);
  const fill = h("i"), el = h("div", { class: "k-bar" }, fill);
  const set = (v: number | null) => {
    el.classList.toggle("k-auto", v === null);
    fill.style.translate = v === null ? "" : `${(Math.min(1, Math.max(0, v)) - 1) * 100}% 0`;
  };
  set(value);
  return { el, set(p) { if (p.value !== undefined) set(p.value); } };
}
