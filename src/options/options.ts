import { DEFAULTS, GROUPS, OPTIONS, loadSettings, resetSettings, saveSettings, type Opt, type Settings } from "../shared/settings";
import { h } from "../shared/dom";

const root = document.getElementById("root")!;
const nav = document.getElementById("nav")!;
const toastEl = document.getElementById("toast")!;
let toastT = 0;
const toast = (msg: string) => {
  toastEl.textContent = msg; toastEl.classList.add("on");
  clearTimeout(toastT); toastT = window.setTimeout(() => toastEl.classList.remove("on"), 1400);
};

let cur: Settings = { ...DEFAULTS };
const set = (id: string, v: boolean | string | number) => { cur[id] = v; saveSettings({ [id]: v }).then(() => toast("Saved")); };

function control(o: Opt): HTMLElement {
  const v = cur[o.id];
  switch (o.type) {
    case "toggle": {
      const i = h("input", { type: "checkbox", checked: v === true, onchange: () => set(o.id, i.checked) });
      return h("label", { class: "sw" }, i, h("i"));
    }
    case "select": {
      const s = h("select", { onchange: () => set(o.id, s.value) },
        o.choices!.map((c) => h("option", { value: c.value, selected: c.value === v }, c.label)));
      return s;
    }
    case "color": {
      const c = h("input", { type: "color", value: String(v), oninput: () => set(o.id, c.value) });
      return c;
    }
    case "range": {
      const out = h("span", { class: "val" }, String(v));
      const r = h("input", { type: "range", min: o.min, max: o.max, step: o.step, value: String(v),
        oninput: () => { out.textContent = r.value; }, onchange: () => set(o.id, Number(r.value)) });
      return h("span", { style: { display: "flex", gap: "10px", alignItems: "center" } }, r, out);
    }
    case "textarea": {
      let t = 0;
      const ta = h("textarea", { spellcheck: false, placeholder: "/* your css */", oninput: () => { clearTimeout(t); t = window.setTimeout(() => set(o.id, ta.value), 500); } });
      ta.value = String(v);
      return ta;
    }
  }
}

function render() {
  root.replaceChildren();
  nav.replaceChildren();
  for (const g of GROUPS) {
    const opts = OPTIONS.filter((o) => o.group === g);
    if (!opts.length) continue;
    nav.append(h("a", { href: `#g-${g}` }, g));
    root.append(h("section", { id: `g-${g}` }, h("h2", null, g), opts.map((o) =>
      h("div", { class: "row" + (o.type === "textarea" ? " stack" : "") },
        h("div", { class: "txt" }, h("div", { class: "lbl" }, o.label), o.desc ? h("div", { class: "desc" }, o.desc) : null),
        control(o)))));
  }
}

document.getElementById("reset")!.addEventListener("click", async () => {
  if (!confirm("Reset all Roxtra settings to defaults?")) return;
  await resetSettings(); cur = { ...DEFAULTS }; render(); toast("Reset");
});
document.getElementById("export")!.addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(cur, null, 2)], { type: "application/json" }));
  const a = h("a", { href: url, download: "roxtra-settings.json" }); a.click(); URL.revokeObjectURL(url);
});
const file = document.getElementById("file") as HTMLInputElement;
document.getElementById("import")!.addEventListener("click", () => file.click());
file.addEventListener("change", async () => {
  try {
    const data = JSON.parse(await file.files![0].text()) as Settings;
    const clean: Settings = {};
    for (const o of OPTIONS) if (typeof data[o.id] === typeof o.default) clean[o.id] = data[o.id]; // ignore unknown / mistyped keys
    await saveSettings(clean); cur = { ...cur, ...clean }; render(); toast("Imported");
  } catch { toast("Invalid file"); }
});

loadSettings().then((s) => { cur = s; render(); });
