// The look and the sortable rows of ROXTRA's layout editors, shared by the page Layout editor (content/layoutEditor.ts, Home tab)
// and the community page editor (content/groupLayoutUi.ts), so both feel the same: drag handle, show/hide tick, up/down buttons.
import { h } from "./dom";
import { icon } from "./icons";

/** Panel CSS scoped to `root` (an id selector such as "#rx-lay"). */
export const panelCss = (R: string) => `
${R} .rx-lay-panel{width:min(380px,calc(100vw - 32px));max-height:78vh;overflow:auto;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);padding:12px}
${R} h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;color:var(--rx-text-strong)}
${R} .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
${R} .rx-tabs{display:flex;flex-wrap:wrap;gap:2px;margin-bottom:8px;border-bottom:1px solid var(--rx-line)}
${R} .rx-tab{cursor:pointer;border:0;background:none;color:inherit;padding:6px 8px;white-space:nowrap;font:inherit;font-weight:600;opacity:.65;border-bottom:2px solid transparent}
${R} .rx-tab[aria-selected=true]{opacity:1;border-bottom-color:var(--rx-emph)}
${R} .rx-row{display:flex;align-items:center;gap:6px;padding:4px 0;border-top:1px solid var(--rx-line)}
${R} .rx-row.rx-off .rx-lbl{opacity:.45;text-decoration:line-through}
${R} .rx-lbl{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
${R} .rx-sm{cursor:pointer;font:inherit;min-width:26px;padding:2px 6px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-2);color:inherit}
${R} .rx-sm:disabled{opacity:.35;cursor:default}
${R} .rx-sm:focus-visible,${R} .rx-tab:focus-visible,${R} input:focus-visible{outline:2px solid var(--rx-brand);outline-offset:1px}
${R} input[type=text],${R} textarea{font:inherit;width:100%;box-sizing:border-box;padding:5px 7px;border-radius:var(--rx-r1);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit;margin:3px 0}
${R} .rx-err{color:var(--rx-neg);min-height:1em;font-size:12px}
${R} .rx-note{font-size:12px;color:var(--rx-text-muted);margin:6px 0}
${R} .rx-bar{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
${R} label.rx-chk{display:flex;gap:6px;align-items:center;padding:3px 0;cursor:pointer}
${R} input[type=checkbox]{accent-color:var(--rx-emph)}
${R} .rx-hl .rx-row{border-radius:var(--rx-r1);transition:background-color var(--rx-dur-1) var(--rx-ease),box-shadow var(--rx-dur-1) var(--rx-ease)}
${R} .rx-hl .rx-row[draggable=true]{cursor:grab}
${R} .rx-hl .rx-row.rx-drag{opacity:.5}
${R} .rx-hl .rx-row.rx-drop{box-shadow:inset 0 2px 0 var(--rx-emph)}
${R} .rx-grip{width:3px;height:14px;flex:none;opacity:.45;border-left:2px dotted currentColor;border-right:2px dotted currentColor}
${R} .rx-hl .rx-row:hover .rx-grip{opacity:.8}`;

export type SortRow = { key: string; label: string; hidden: boolean; note?: string; fixed?: boolean };
export type SortHandlers = {
  move: (key: string, delta: number) => unknown;
  /** Drop `key` before `target` (undefined = last). */
  drop: (key: string, target?: string) => unknown;
  /** Show/hide; resolve false to undo the tick (the save failed). */
  show: (key: string, show: boolean) => Promise<boolean | void> | void;
};

/** Sortable rows (`.rx-hl`): drag a row, or use its up/down buttons (keyboard); untick to hide. `fixed` rows only toggle. */
export function sortableRows(entries: SortRow[], on: SortHandlers): HTMLElement {
  const box = h("div", { class: "rx-hl" });
  let dragKey: string | undefined;
  const movable = entries.filter((e) => !e.fixed);
  const target = (el: HTMLElement, key?: string) => {
    el.addEventListener("dragover", (ev) => { if (!dragKey) return; ev.preventDefault(); el.classList.add("rx-drop"); });
    el.addEventListener("dragleave", () => el.classList.remove("rx-drop"));
    el.addEventListener("drop", (ev) => { ev.preventDefault(); el.classList.remove("rx-drop"); const k = dragKey; if (k && k !== key) on.drop(k, key); });
  };
  for (const e of entries) {
    const i = movable.indexOf(e);
    const row = h("div", { class: "rx-row" + (e.hidden ? " rx-off" : ""), draggable: e.fixed ? null : "true", "data-key": e.key },
      h("span", { class: "rx-grip", "aria-hidden": "true", style: e.fixed ? { visibility: "hidden" } : null }),
      h("label", { class: "rx-chk", title: "Show" },
        h("input", { type: "checkbox", checked: !e.hidden, "aria-label": `Show ${e.label}`, onchange: async (ev: Event) => {
          const input = ev.target as HTMLInputElement;
          if ((await on.show(e.key, input.checked)) === false) input.checked = !e.hidden;
        } })),
      h("span", { class: "rx-lbl", title: e.label }, e.label, e.note ? h("span", { class: "rx-note" }, " " + e.note) : ""),
      e.fixed ? null : h("button", { class: "rx-sm", type: "button", "aria-label": `Move ${e.label} up`, disabled: i === 0, onclick: () => on.move(e.key, -1) }, icon("chevron-up", 14)),
      e.fixed ? null : h("button", { class: "rx-sm", type: "button", "aria-label": `Move ${e.label} down`, disabled: i === movable.length - 1, onclick: () => on.move(e.key, 1) }, icon("chevron-down", 14)));
    if (!e.fixed) {
      row.addEventListener("dragstart", (ev) => { dragKey = e.key; row.classList.add("rx-drag"); ev.dataTransfer?.setData("text/plain", e.key); if (ev.dataTransfer) ev.dataTransfer.effectAllowed = "move"; });
      row.addEventListener("dragend", () => { dragKey = undefined; row.classList.remove("rx-drag"); box.querySelectorAll(".rx-drop").forEach((n) => n.classList.remove("rx-drop")); });
      target(row, e.key);
    }
    box.append(row);
  }
  // a drop below the last row puts the section last
  const end = h("div", { class: "rx-row", style: { minHeight: "10px", borderTop: "0" } });
  target(end);
  box.append(end);
  return box;
}
