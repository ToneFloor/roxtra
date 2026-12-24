// Skin colour, for the whole body or one part.
import { h } from "../../../../../core";
import { chip, segments } from "../../../../../ui/flow.shared";
import { colorField } from "../../../../../ui/forms.shared";
import { COLOR_LABEL } from "../../../look/groups";
import { normHex } from "../../../look/read";
import { COLOR_KEYS, isObj, type ColorKey, type Colors } from "../../../look/types";
import { failed } from "../../../view.shared";
import type { Screen } from "../app";
import { rulesNow } from "../now";

type Target = "all" | ColorKey;
/** Roblox's own list, in its own order. */
const hexes = (list: unknown): string[] => Array.isArray(list) ? list.flatMap((c) => (isObj(c) && normHex(c["hexColor"])) || []) : [];
export const screen: Screen = (e, ctx) => {
  const { store } = e, parts = h("div", { class: "actions", role: "toolbar", "aria-label": "Body part" }), dots = h("div", { class: "swatches", role: "group", "aria-label": "Colors" }), miss = h("div");
  let at: Target = "all", which: "skin" | "all" = "skin", lists: { skin: readonly string[]; all: readonly string[] } | null = null;
  const have = (): Colors => store.look.colors ?? Object.fromEntries(COLOR_KEYS.map((k) => [k, "#A3A2A5"])) as Colors;
  const cur = (): string | null => { const c = have(); if (at !== "all") return c[at]; return COLOR_KEYS.every((k) => c[k] === c.headColor3) ? c.headColor3 : null; };
  const paint = (hex: string, live = false) => { const v = normHex(hex); if (!v) return; const c = have(), next = at === "all" ? Object.fromEntries(COLOR_KEYS.map((k) => [k, v])) as Colors : { ...c, [at]: v }; if (live) store.editLive({ colors: next }); else store.edit({ colors: next }); };
  let rest = () => {};
  const keep = () => store.set(store.doc); // the browser's picker doesn't say when it is let go: a moment without a new color is one undo step
  const own = colorField({ label: "Your own color", value: (cur() ?? have().headColor3).toLowerCase(), onChange: (v) => { paint(v, true); rest(); rest = ctx.after(400, keep); } });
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
    dots.replaceChildren(...lists[which].map((hex) => { const b = h("button", { type: "button", "aria-label": hex, title: hex, "data-hex": hex, style: { background: hex } }); b.addEventListener("click", (ev) => { if (ev.isTrusted) paint(hex); }); return b; }));
    draw();
  };
  const load = (): Promise<void> => rulesNow(ctx).then((r) => {
    miss.replaceChildren();
    const all = hexes(r.bodyColorsPalette), skin = hexes((r as { basicBodyColorsPalette?: unknown }).basicBodyColorsPalette);
    lists = { skin: skin.length ? skin : all, all }; fill();
  }, (x: unknown) => { if (!ctx.signal.aborted) miss.replaceChildren(failed("Couldn't load the colors.", x, () => void load())); });
  void load();
  store.on(draw, ctx.signal);
  ctx.undo(keep);
  return h("div", { class: "form" }, parts, segments({ label: "Colors", value: which, choices: [{ value: "skin", label: "Skin tones" }, { value: "all", label: "All colors" }], onChange: (v) => { which = v; fill(); } }).el, dots, miss, own.el);
};
