// The red pill that says streamer mode is on, in the kit's stack at the bottom: a message never covers it, and it never covers the chat.
import { h, report, type Feature, type SettingId, type Start } from "../../../core";
import { real, use } from "../../../ui";
import { dock, toast } from "../../../ui/toast.shared";
import { hiddenParts, PARTS } from "./parts";
import { toggleStreamer } from "./toggle";

export const feature: Feature = { on: "streamer.preset", pages: "*", when: "idle" };

const CSS = `#rx-streamer-pill{display:flex;align-items:center;gap:8px;height:32px;padding:0 14px;border:0;border-radius:var(--rx-pill);background:var(--rx-neg);color:var(--rx-on-neg);font-size:12px;font-weight:700;cursor:pointer}
#rx-streamer-pill:hover{background:color-mix(in srgb,var(--rx-on-neg) 14%,var(--rx-neg))}#rx-streamer-pill:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}#rx-streamer-pill::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}`;

export const start: Start = (ctx) => {
  use(CSS);
  // a new one each time: one that is still fading out when the mode comes back on would stay unpressable
  const pill = () => h("button", { id: "rx-streamer-pill", type: "button", "aria-label": "Streamer mode is on. Press to turn it off.",
    onclick: (e: Event) => { if (real(e)) toggleStreamer().catch((x) => { report("streamer", x); toast({ text: "Couldn't switch streamer mode. Try again.", kind: "bad" }); }); } }, "Streamer mode");
  let leave: (() => void) | null = null;
  const draw = () => {
    if (hiddenParts(ctx.get).length) leave ??= dock(pill());
    else { leave?.(); leave = null; } // Custom with nothing ticked
  };
  draw();
  ctx.watch(["streamer.preset", ...PARTS.map((p): SettingId => `streamer.p.${p}`)], draw);
  ctx.undo(() => leave?.());
};
