// R6 or R15, and the size of the body. Depth follows the width.
import { h } from "../../../../../core";
import { segments } from "../../../../../ui/flow.shared";
import { slider } from "../../../../../ui/forms.shared";
import { scaleRule } from "../../../look/body";
import type { ScaleKey, Scales } from "../../../look/types";
import type { Screen } from "../app";
import { depthFor } from "../wear";

const NAMES = { height: "Height", width: "Width", head: "Head", bodyType: "Body type", proportion: "Proportions" } as const;
const PLAIN: Scales = { height: 1, width: 1, head: 1, depth: 1, proportion: 0, bodyType: 0 };
export const screen: Screen = (e, ctx) => {
  const { store } = e, note = h("p", { class: "muted small" }, "R6 bodies have one size. These sliders count for R15.");
  const type = segments<"R6" | "R15">({ label: "Body", value: store.look.type ?? "R15", choices: [{ value: "R6", label: "R6, 6 parts" }, { value: "R15", label: "R15, 15 parts" }], onChange: (t) => store.edit({ type: t }) });
  const rows = (Object.keys(NAMES) as (keyof typeof NAMES)[]).map((k) => {
    const r = scaleRule(k, e.rules), put = (v: number) => { const s = { ...(store.look.scales ?? PLAIN), [k]: Math.round(v * 1000) / 1000 }; if (k === "width") s.depth = depthFor(v); return s; }, now = () => (store.look.scales ?? PLAIN)[k as ScaleKey];
    const s = slider({ label: NAMES[k], min: r.min, max: r.max, step: r.increment || 0.01, value: now(), format: (v) => `${Math.round(v * 100)}%`, onInput: (v) => store.editLive({ scales: put(v) }), onChange: (v) => store.edit({ scales: put(v) }) });
    return { s, now };
  });
  const draw = () => { const r6 = store.look.type === "R6"; type.set({ value: store.look.type ?? "R15" }); note.hidden = !r6; for (const { s, now } of rows) s.set({ value: now(), disabled: r6 }); };
  store.on(draw, ctx.signal);
  ctx.undo(() => store.drop());
  draw();
  return h("div", { class: "form" }, type.el, note, ...rows.map(({ s }) => s.el));
};
