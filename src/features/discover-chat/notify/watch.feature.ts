// The Watch row in the ROXTRA card on item and bundle pages. It only edits the local watch list; the background does the checking.
import { h, type Feature, type Start } from "../../../core";
import { robux } from "../../../core/format";
import { viewer } from "../../../core/net";
import { mount } from "../../../ui";
import { collapse } from "../../../ui/flow.shared";
import { textField, toggle } from "../../../ui/forms.shared";
import { toast } from "../../../ui/toast.shared";
import { itemRow, showRow } from "../../items/public";
import { changeActivity, onActivity, readActivity, type ActivityOp } from "./activity";

export const feature: Feature = { on: "notify.items", pages: ["item", "bundle"], when: "idle" };

export const start: Start = async (ctx) => {
  const me = viewer(), id = Number(ctx.page.id), item = ctx.page.name === "bundle" ? "Bundle" as const : "Asset" as const;
  if (!me || !id) return; // signed out: there is no account to keep a list for
  const host = itemRow(ctx, "watch"), root = mount(host, { signal: ctx.signal, css: ".rx{display:grid;gap:8px;min-height:40px;align-content:center}" });
  const bad = (e: unknown) => void toast({ text: e instanceof Error ? e.message : "Couldn't save.", kind: "bad" });
  const mine = async () => (await readActivity(me)).watches.find((w) => w.id === id && w.type === item);
  const save = (op: ActivityOp) => changeActivity(me, op).catch((e: unknown) => { bad(e); throw e; });
  const nameHere = () => (document.querySelector(".item-details-name-row h1, .item-name-container h1, h1")?.textContent ?? "").trim() || document.title.replace(/\s*-\s*Roblox.*$/i, "").trim();
  let was = await mine().catch((e: unknown) => { bad(e); return null; });
  if (ctx.signal.aborted) return;
  if (was === null) { showRow(host, false); return; } // the list can't be read

  const price = textField({ label: "Alert at or below (R$)", placeholder: "Any drop", maxLength: 12, onInput: () => price.set({ error: null }), onSubmit: () => target() });
  price.input.inputMode = "numeric";
  const target = () => {
    const text = price.input.value.replace(/[,\s]/g, ""), n = text === "" ? null : /^\d{1,10}$/.test(text) ? Number(text) : NaN;
    if (Number.isNaN(n)) { price.set({ error: "Enter a whole number of Robux, or nothing for any drop." }); return; }
    if (!was || n === was.target) return;
    changeActivity(me, { type: "target", id, item, target: n }).then(() => toast({ text: n === null ? "Alerts at any drop" : `Alerts at ${robux(n)} or less`, kind: "good" }), (e: unknown) => price.set({ error: e instanceof Error ? e.message : "Couldn't save." }));
  };
  price.input.addEventListener("blur", target);
  const more = h("div", { hidden: !was, style: { maxWidth: "240px" } }, price.el);
  const on = toggle({ label: "Watch this item", checked: !!was, onChange: (yes) => save(yes ? { type: "watch", id, item, name: nameHere() } : { type: "unwatch", id, item }) });
  const draw = (now: typeof was) => {
    was = now;
    on.set({ checked: !!now });
    if (price.el.getRootNode() instanceof ShadowRoot && (price.el.getRootNode() as ShadowRoot).activeElement !== price.input) price.set({ value: now?.target == null ? "" : String(now.target) }); // never over what is being typed
    if (more.hidden === !!now) void collapse(more, !!now);
  };
  root.box.append(on.el, h("p", { class: "muted small" }, "A pop-up when the price drops, it is back on sale, or a new lowest resale appears."), more);
  draw(was);
  ctx.undo(onActivity(me, () => void mine().then((now) => { if (!ctx.signal.aborted) draw(now); }, () => {})));
};
