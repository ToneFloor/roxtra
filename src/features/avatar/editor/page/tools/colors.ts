// Skin colour, for the whole body or one part.
import { h } from "../../../../../core";
import { chip, segments } from "../../../../../ui/flow.shared";
import { colorField } from "../../../../../ui/forms.shared";
import { COLOR_LABEL } from "../../../look/groups";
import { normHex } from "../../../look/read";
import { COLOR_KEYS, type ColorKey, type Colors } from "../../../look/types";
import type { Screen } from "../app";

type Target = "all" | ColorKey;
export const screen: Screen = (e, ctx) => {
  const { store } = e, parts = h("div", { class: "actions", role: "toolbar", "aria-label": "Body part" }), dots = h("div", { class: "swatches", role: "group", "aria-label": "Colours" });
  let at: Target = "all", which: "skin" | "all" = "skin", lists: { skin: readonly string[]; all: readonly string[] } | null = null;
  const have = (): Colors => store.look.colors ?? Object.fromEntries(COLOR_KEYS.map((k) => [k, "#A3A2A5"])) as Colors;
  const cur = (): string | null => { const c = have(); if (at !== "all") return c[at]; return COLOR_KEYS.every((k) => c[k] === c.headColor3) ? c.headColor3 : null; };
  const paint = (hex: string, live = false) => { const v = normHex(hex); if (!v) return; const c = have(), next = at === "all" ? Object.fromEntries(COLOR_KEYS.map((k) => [k, v])) as Colors : { ...c, [at]: v }; if (live) store.editLive({ colors: next }); else store.edit({ colors: next }); };
  const own = colorField({ label: "Your own colour", value: (cur() ?? have().headColor3).toLowerCase(), onChange: (v) => paint(v) });
  own.el.addEventListener("input", (ev) => { const i = ev.target; if (ev.isTrusted && i instanceof HTMLInputElement && i.type === "color") paint(i.value, true); });
  const targets: readonly [Target, string][] = [["all", "Whole body"], ...COLOR_KEYS.map((k): [Target, string] => [k, COLOR_LABEL[k]])];
  const chips = targets.map(([k, label]) => { const c = chip({ label, pressed: k === at, onPress: () => { at = k; draw(); } }); parts.append(c.el); return { k, c }; });
  const draw = () => {
    const now = cur();
    for (const { k, c } of chips) c.set({ pressed: k === at });
    if (now) own.set({ value: now.toLowerCase() });
    for (const b of dots.children) b.setAttribute("aria-pressed", String(now === (b as HTMLElement).dataset["hex"]));
  };
  const fill = () => {
    if (!lists) return;
    dots.replaceChildren(...lists[which].map((x) => { const hex = `#${x.toUpperCase()}`, b = h("button", { type: "button", "aria-label": hex, title: hex, "data-hex": hex, style: { background: hex } }); b.addEventListener("click", (ev) => { if (ev.isTrusted) paint(hex); }); return b; }));
    draw();
  };
  void import("../engine").then((m) => { lists = { skin: m.SKIN, all: m.ALL_COLORS }; fill(); }, (x: unknown) => e.oops("The colours could not be loaded.", x));
  store.on(draw, ctx.signal);
  ctx.undo(() => store.drop());
  return h("div", { class: "form" }, parts, segments({ label: "Colours", value: which, choices: [{ value: "skin", label: "Skin tones" }, { value: "all", label: "All colours" }], onChange: (v) => { which = v; fill(); } }).el, dots, own.el);
};
