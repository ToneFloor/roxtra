// The panel behind the ROXTRA tab. Each pane is a file of its own that loads when it is opened. The switches decide which ones there are.
import { h, type Ctx, type SettingId } from "../../../core";
import { mount } from "../../../ui";
import { emptyState, skeleton, tabs } from "../../../ui/flow.shared";
import { iClose } from "../../../ui/icons";
import { iconButton } from "../../../ui";
import { reporter } from "../classic/advanced.shared";
import { viewer } from "../net";
import { failed, VIEW_CSS } from "../view.shared";
import { makeDesk, type Desk } from "./desk";

export type Pane = (ctx: Ctx, d: Desk) => HTMLElement;
type Module = { pane: Pane };
const PANES: readonly { id: string; label: string; on?: SettingId; load(): Promise<Module> }[] = [
  { id: "summary", label: "My avatar", load: () => import("./pane-summary") },
  { id: "outfits", label: "Outfits", load: () => import("./pane-outfits") },
  { id: "items", label: "Owned items", load: () => import("./pane-items") },
];
const CSS = `${VIEW_CSS}
.top{display:flex;align-items:center;gap:var(--rx-s2);margin:var(--rx-s4) 0 var(--rx-s2)}.top h2{flex:1;margin:0}
.say:empty{display:none}.say{margin-bottom:var(--rx-s2)}
.cols{display:grid;grid-template-columns:minmax(0,320px) minmax(0,1fr);gap:var(--rx-s5);align-items:start}
@container (width<720px){.cols{grid-template-columns:minmax(0,1fr)}}
.lines{margin:0;padding-inline-start:18px}
.entry{display:flex;align-items:center;gap:var(--rx-s3);min-height:64px;border-top:1px solid var(--rx-line)}.entry .pic{width:48px;height:48px;flex:none}
.entry .what{flex:1;min-width:0}.entry .what>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fields{display:flex;flex-wrap:wrap;gap:var(--rx-s3);align-items:end}.fields>*{flex:1 1 180px;max-width:320px}`;

export function openPanel(ctx: Ctx, host: HTMLElement, close: () => void): void {
  const root = mount(host, { signal: ctx.signal, closed: true, css: CSS }), box = h("div", { style: { containerType: "inline-size" } }), uid = viewer();
  root.box.append(box);
  const head = h("div", { class: "top" }, h("h2", null, "ROXTRA avatar tools"), iconButton({ icon: iClose, label: "Close", kind: "quiet", onPress: close }).el);
  if (!uid) { box.append(head, emptyState({ title: "Sign in to Roblox first" })); return; }
  const { el: status, say } = reporter(ctx), desk = makeDesk(ctx, uid, say), mine = PANES.filter((p) => !p.on || ctx.get(p.on) === true);
  const ready = desk.load();
  ready.catch(() => {});
  let pane = new AbortController();
  const show = (id: string): HTMLElement => {
    pane.abort();
    const p = mine.find((x) => x.id === id)!, stop = pane = new AbortController(), out = h("div", null, skeleton("box", { height: 240 }));
    const life = Object.create(ctx, { signal: { value: AbortSignal.any([ctx.signal, stop.signal]) }, after: { value: (ms: number, run: () => void) => ctx.after(ms, () => { if (!stop.signal.aborted) run(); }) } }) as Ctx;
    const go = (first: Promise<void>) => { Promise.all([p.load(), first]).then(([m]) => { if (!stop.signal.aborted) out.replaceChildren(m.pane(life, desk)); }, (e: unknown) => {
      if (!life.signal.aborted) out.replaceChildren(failed("Your avatar could not be loaded.", e, () => { out.replaceChildren(skeleton("box", { height: 240 })); go(desk.load()); }));
    }); };
    go(desk.look ? Promise.resolve() : ready);
    return out;
  };
  ctx.undo(() => pane.abort());
  box.append(head, status, tabs({ label: "ROXTRA avatar tools", value: mine[0]!.id, tabs: mine.map((p) => ({ value: p.id, label: p.label })), panel: show }).el);
}
