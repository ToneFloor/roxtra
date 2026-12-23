// The UGC Tester: paste ids or links and see them on your avatar, or on a mannequin, in 3D. It only reads: every look is a picture Roblox builds, your
// own avatar never changes. A change waits 700 ms for the next one, so trying things quickly builds few models.
import { h, type Ctx } from "../../../core";
import { many } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { whoIs, type Life } from "../../../core/net";
import { button, enter, exit, iconButton } from "../../../ui";
import { failed, reorder, segments } from "../../../ui/flow.shared";
import { checkbox, colorField, textField } from "../../../ui/forms.shared";
import { iClose, iCopy, iTrash } from "../../../ui/icons";
import { copy, undoable } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { ASSET_NAME, Avatar3dError, asAvatar3dError, loadViewer, lookToV2, plainNote, previewable, renderBody, wornLook, type Orbit, type V2Avatar, type ViewerHandle } from "../../avatar/public";
import { find } from "./find";
import { composeLook, hex6, layeredOnR6, parseRefs, SKIN, whyNot, type Look, type Ref, type Rig, type TestItem } from "./look";

const CSS = `.k-wn{width:min(1000px,100%)!important}.t{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:20px;padding-top:4px}
.stage{position:relative;min-height:460px;overflow:hidden;border-radius:var(--rx-r3);background:var(--rx-surface-3)}.st{position:absolute;inset:0}.st.wait{opacity:0;pointer-events:none}
.msg{display:grid;place-content:center;justify-items:center;gap:12px;height:100%;padding:24px;text-align:center;color:var(--rx-text-muted)}.msg .k-fa{justify-items:center}
.busy{position:absolute;left:12px;top:12px;z-index:3;padding:5px 12px;border-radius:var(--rx-pill);background:var(--rx-surface-0);color:var(--rx-text);box-shadow:var(--rx-shadow-1);font-size:12px}
.side{display:flex;flex-direction:column;gap:14px;min-width:0}.add{display:flex;align-items:end;gap:8px}.add>:first-child{flex:1;min-width:0}
.note{margin:0;color:var(--rx-text-muted);font-size:12px;line-height:1.45}.note:empty{display:none}
ul{display:flex;flex-direction:column;gap:4px;max-height:264px;margin:0;padding:0;overflow:auto;list-style:none;scrollbar-width:thin}li{display:flex;align-items:center;gap:12px;padding:6px 8px;border-radius:var(--rx-r2);background:var(--rx-surface-2)}
.off>.pic,.off>.nm{opacity:.55}.pic{flex:none;width:44px;height:44px;overflow:hidden;border-radius:var(--rx-r1);background:var(--rx-surface-3)}.pic img{display:block;width:100%;height:100%}
.nm{flex:1;min-width:0;font-size:12px;color:var(--rx-text-muted)}.nm a{display:block;overflow:hidden;color:var(--rx-text-strong);font-weight:600;font-size:13px;text-decoration:none;text-overflow:ellipsis;white-space:nowrap}
.row{display:flex;align-items:center;gap:12px;flex-wrap:wrap}.row>b{flex:0 0 44px;color:var(--rx-text-strong)}.skin{display:flex;flex-wrap:wrap;align-items:center;gap:6px}.skin button.c{width:24px;height:24px;padding:0;border:1px solid var(--rx-line-strong);border-radius:50%;cursor:pointer}.skin button.c[aria-pressed=true]{outline:2px solid var(--rx-text-strong);outline-offset:2px}
@media (max-width:760px){.t{grid-template-columns:100%}.stage{min-height:340px}}`;
type Row = TestItem & { bad?: string };
type Model = { box: HTMLElement; view: ViewerHandle | null };
type Tester = { add(refs: readonly Ref[]): Promise<void>; el: HTMLElement; ready(): void };

function tester(life: Life): Tester {
  const items: Row[] = [], drawn = new Map<number, HTMLElement>();
  let body: "me" | "plain" = "me", rig: Rig | null = null, color: string | null = null, me: V2Avatar | null = null, turn = 0, timer = 0, angle: Orbit | null = null;
  let shown: Model | null = null, next: Model | null = null;
  life.signal.addEventListener("abort", () => { clearTimeout(timer); shown?.view?.destroy(); next?.view?.destroy(); });
  const look = (): Look => ({ base: body === "me" ? me : null, items: items.filter((i) => !i.bad), rig, color });

  // ── the model ──
  const busy = h("div", { class: "busy", role: "status", hidden: true }, "Building…"), stage = h("div", { class: "stage" }, busy);
  const drop = (s: Model | null) => { s?.view?.destroy(); s?.box.remove(); };
  const working = (on: boolean) => { if (on === !busy.hidden) return; if (on) void enter(busy, { from: "fade" }); else void exit(busy, { to: "fade", remove: false }); };
  /** The new one comes in over the old one, which goes when it is covered. */
  const reveal = (s: Model) => { const old = shown; shown = s; next = null; s.box.classList.remove("wait"); void enter(s.box, { from: "fade" }).then(() => drop(old)); };
  function fail(text: string, again: Avatar3dError | null): void {
    drop(next);
    const box = h("div", { class: "st" }, again ? h("div", { class: "msg" }, failed(text, again, () => void build())) : h("div", { class: "msg", role: "alert" }, text));
    stage.append(box); reveal({ box, view: null });
  }
  async function build(): Promise<void> {
    const mine = ++turn, over = () => mine !== turn || life.signal.aborted;
    working(true);
    try {
      if (body === "me" && !me) {
        const uid = await whoIs({ signal: life.signal });
        if (!uid) throw new Avatar3dError("login");
        const worn = lookToV2(await wornLook(life, uid));
        me = worn;
      }
      const viewer = await loadViewer();
      if (over()) return;
      drop(next); // a model that is not ready yet and nobody waits for any more
      angle = shown?.view?.orbit() ?? angle; // the next look keeps the angle you turned it to
      const box = h("div", { class: "st wait" }), view = viewer.mountViewer(life, (stage.append(box), box), renderBody(composeLook(look()).avatar), { rateLimitUi: false, orbit: angle });
      const s: Model = next = { box, view };
      await view.ready;
      if (over()) return;
      reveal(s);
    } catch (e) {
      if (over()) return;
      const status = (e as { status?: unknown } | null)?.status, x = status === 401 || status === 403 ? new Avatar3dError("login") : status === 429 ? new Avatar3dError("rate", "rate", (e as { retryAfter: number | null }).retryAfter ?? 0) : asAvatar3dError(e);
      fail(plainNote(x.kind, x.retryAfter), x.kind === "error" || x.kind === "rate" ? x : null);
    }
    working(false);
  }
  function changed(ms = 700): void { say(); clearTimeout(timer); timer = window.setTimeout(() => void build(), ms); }

  // ── the list ──
  const list = h("ul", { "aria-label": "Items on the test avatar" }), note = h("p", { class: "note", role: "status" }), tip = h("p", { class: "note" }), none = h("p", { class: "note" }, "Paste IDs or links above: shirts, pants, T-shirts, accessories, layered clothing, heads, faces, body parts or whole bundles.");
  const say = () => { tip.textContent = layeredOnR6(look()) ? "Layered clothing does not show on R6 bodies: switch Rig to R15." : "Drag to turn, Shift + drag to move, scroll to zoom."; none.hidden = items.length > 0; clear.set({ disabled: !items.length }); ids.set({ disabled: !items.length }); };
  function row(i: Row): HTMLElement {
    const old = drawn.get(i.id);
    if (old) return old;
    const pic = h("div", { class: "pic" });
    void thumb(life, "assets", i.id).then((u) => { if (u) { const img = h("img", { src: u, alt: "" }); pic.append(img); void enter(img, { from: "fade" }); } }, () => {});
    const kind = i.bad ?? (ASSET_NAME[i.assetTypeId] ?? `Type ${i.assetTypeId}`).replace(/([a-z])([A-Z])/g, "$1 $2") + (i.from ? ` · bundle ${i.from}` : "");
    const el = h("li", { "data-id": String(i.id), class: i.on ? "" : "off" }, pic, h("div", { class: "nm" }, h("a", { href: `https://www.roblox.com/catalog/${i.id}/`, target: "_blank", rel: "noopener noreferrer", title: i.name }, i.name), kind),
      checkbox({ label: `Wear ${i.name}`, hideLabel: true, checked: i.on, disabled: !!i.bad, onChange: (on) => { i.on = on; el.classList.toggle("off", !on); changed(); } }).el,
      iconButton({ icon: iClose, label: `Remove ${i.name}`, onPress: () => {
        const n = items.indexOf(i);
        items.splice(n, 1); draw(); changed();
        const { close } = undoable(`${i.name} removed`, () => { if (items.some((x) => x.id === i.id)) return; items.splice(n, 0, i); draw(); changed(); });
        life.signal.addEventListener("abort", close); // the list goes with the window
      } }).el);
    drawn.set(i.id, el);
    return el;
  }
  function draw(): void {
    for (const k of drawn.keys()) if (!items.some((i) => i.id === k)) queueMicrotask(() => drawn.delete(k));
    void reorder(list, () => { const want = items.map(row); for (const c of [...list.children]) if (!want.includes(c as HTMLElement)) c.remove(); want.forEach((w, n) => { if (list.children[n] !== w) list.insertBefore(w, list.children[n] ?? null); }); });
    say();
  }
  const refText = (r: Ref) => (r.kind === "bundle" ? `https://www.roblox.com/bundles/${r.id}/` : String(r.id));
  async function add(refs: readonly Ref[]): Promise<void> {
    if (!refs.length) return;
    note.textContent = `Looking up ${many(refs.length, "item")}…`;
    const found = await find(life, refs), lost: string[] = [], again: Ref[] = [];
    if (life.signal.aborted) return;
    let bad = 0;
    found.forEach((parts, n) => {
      if (!parts || parts.some((p) => p.lost)) again.push(refs[n]!);
      if (parts && !parts.length) lost.push(`Bundle ${refs[n]?.id} not found.`);
      for (const p of parts ?? []) {
        if (p.lost || items.some((i) => i.id === p.id)) continue;
        const ok = previewable(p.assetTypeId);
        if (!ok) bad++;
        items.push(ok ? p : { ...p, on: false, bad: whyNot(p.assetTypeId) });
      }
    });
    if (again.length) field.set({ value: [...again.map(refText), ...(field.input.value ? [field.input.value] : [])].join(" ") }); // before what was typed meanwhile
    note.textContent = [again.length ? `Couldn't read ${again.length} of ${refs.length}. Press Add to try again.` : "", ...lost, bad ? `${bad} can't be shown on the model: see the list.` : ""].filter(Boolean).join(" ");
    draw(); changed(0);
  }

  // ── the controls ──
  const take = () => { const refs = parseRefs(field.input.value); if (!refs.length) { note.textContent = "No IDs found: paste numbers or roblox.com item or bundle links."; return; } field.set({ value: "" }); void add(refs); };
  const field = textField({ label: "Item links or IDs", hideLabel: true, placeholder: "Item links or IDs", rows: 1 }); // a box of lines, so a pasted list keeps its line ends; the kit leaves Enter to a new line there
  (field.input as HTMLElement).addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing && !e.repeat) { e.preventDefault(); take(); } });
  const clear = button({ label: "Clear all", icon: iTrash, kind: "quiet", size: "s", onPress: async () => {
    if (!await confirm({ signal: life.signal, title: "Clear all items?", confirm: "Clear", danger: true, body: "This list is not saved anywhere. Press Copy IDs first to keep it." })) return;
    items.length = 0; draw(); changed();
  } });
  const ids = button({ label: "Copy IDs", icon: iCopy, kind: "quiet", size: "s", onPress: () => copy([...new Set(items.map((i) => refText(i.from ? { id: i.from, kind: "bundle" } : { id: i.id, kind: "asset" })))].join(" "), ids) }); // can be pasted here again
  const skins = SKIN.map((c) => { const b = h("button", { type: "button", class: "c", title: `#${c}`, "aria-label": `Body color #${c}`, "aria-pressed": "false", style: { background: `#${c}` } }); b.addEventListener("click", () => pick(c)); return [c, b] as const; });
  const keep = button({ label: "Keep", size: "s", pressed: true, onPress: () => pick(null) });
  const pick = (c: string | null) => { color = c; keep.set({ pressed: c === null }); for (const [k, b] of skins) b.setAttribute("aria-pressed", String(k === c)); changed(); };
  const line = (label: string, ...what: Node[]) => h("div", { class: "row" }, h("b", {}, label), what);
  const el = h("div", { class: "t" }, stage, h("div", { class: "side" }, h("div", { class: "add" }, field.el, button({ label: "Add", kind: "primary", onPress: take }).el), note, none, list,
    line("Body", segments({ label: "Body", value: "me", choices: [{ value: "me", label: "My avatar" }, { value: "plain", label: "Mannequin" }], onChange: (v) => { body = v as typeof body; changed(); } }).el),
    line("Rig", segments({ label: "Rig", value: "keep", choices: [{ value: "keep", label: "Keep" }, { value: "R15", label: "R15" }, { value: "R6", label: "R6" }], onChange: (v) => { rig = v === "keep" ? null : v as Rig; changed(); } }).el),
    line("Skin", h("div", { class: "skin", role: "group", "aria-label": "Body color" }, keep.el, skins.map(([, b]) => b), colorField({ label: "Any body color", value: "#ffcc99", onChange: (c) => pick(hex6(c)) }).el)),
    tip, h("div", { class: "row" }, clear.el, ids.el)));
  field.input.setAttribute("autofocus", "");
  say();
  return { el, add, ready: () => changed(0) };
}

let open: Tester | null = null;
/** One at a time: a second call puts its items into the open one. */
export async function openTester(ctx: Ctx, refs: readonly Ref[], from?: Element): Promise<void> {
  if (open) return open.add(refs);
  const life = new AbortController(), t = open = tester(life);
  openDialog({ title: from?.textContent?.trim() || "UGC Tester", size: "l", css: CSS, ...(from ? { from } : {}), signal: ctx.signal, body: t.el, onClose: () => { open = null; life.abort(); } });
  if (refs.length) await t.add(refs); else t.ready();
}
