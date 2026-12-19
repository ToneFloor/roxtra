// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:112292-112300 (UGC Tester setting: what it tries: clothing, accessories, layered clothing, heads, body parts), 153045 (/ugc-tester page route), src/main-deferred/chunk-121.js:2680, 3322 (page title and heading). Feature scope and naming only; the code is ROXTRA's own, on its 3D viewer and render helper.
// UGC Tester: paste asset ids, item or bundle links and try them on your avatar (or a grey mannequin) in 3D; mix several, switch
// R15 / R6, pick one body colour. NOT a content script: an ES module (content/ugctester-ui.js) imported on a click from the item
// page ("Test on avatar": item3dUi.ts, itemextras.ts), the Avatar Studio's "UGC Tester" tab (avatareditor.ts) or /my/avatar#rx-ugc.
// READ ONLY: every look is a render request (POST avatar/v1/avatar/render through shared/avatarRender.ts, via the 3D viewer) and
// GET / catalog-details reads; your real avatar never changes. Renders are cached per definition by the viewer for this tab, and a
// change waits 700 ms for the next one before asking Roblox, so trying things quickly costs few renders.
import { ApiError, rbx, thumb } from "../shared/api";
import { viewerId } from "../shared/session";
import { closeAnimated, h, injectStyle } from "../shared/dom";
import { ASSET_NAME, plainNote, previewable, renderBody, type V2Avatar } from "../shared/avatar3d";
import { getOutfitFull } from "../shared/outfitApi";
import { loadViewer, asAvatar3dError, type ViewerHandle } from "../shared/view3dLoader";
import { SKIN, composeLook, hex6, layeredOnR6, parseRefs, whyNot, type Look, type Ref, type Rig, type TestItem } from "../shared/ugcTester";

export type { Ref };
export { parseRefs };
const CSS = `
.rx-ugc-back{position:fixed;inset:0;z-index:10050;background:var(--rx-scrim);display:flex;align-items:center;justify-content:center;padding:16px;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease)}
.rx-ugc-dlg{box-sizing:border-box;width:min(1000px,100%);max-height:calc(100vh - 32px);overflow:auto;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);border:1px solid var(--rx-line);box-shadow:var(--rx-shadow-2);padding:0 16px 16px;font:13px var(--rx-font);animation:rx-pop-in var(--rx-dur-3) var(--rx-ease)}
.rx-ugc-head{display:flex;align-items:center;gap:10px;padding:12px 0 8px;position:sticky;top:0;background:var(--rx-surface-1);z-index:2}
.rx-ugc-head h3{margin:0;font-size:17px;color:var(--rx-text-strong)}
.rx-ugc-head .rx-ugc-note{color:var(--rx-text-muted);font-size:12px;flex:1}
.rx-ugc-x{cursor:pointer;border:0;background:none;color:inherit;font-size:22px;line-height:1;padding:2px 6px;border-radius:var(--rx-r1)}
.rx-ugc-x:hover{background:var(--rx-hover)}
.rx-ugc{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:16px}
.rx-ugc-stage{position:relative;min-height:440px;border-radius:var(--rx-r3);overflow:hidden;background:var(--rx-surface-3)}
.rx-ugc-stage>.rx-ugc-st{position:absolute;inset:0;transition:opacity var(--rx-dur-2) var(--rx-ease)}
.rx-ugc-stage>.rx-ugc-st.rx-next{opacity:0;pointer-events:none}
.rx-ugc-msg{position:absolute;inset:0;display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center;text-align:center;padding:24px;color:var(--rx-text-muted)}
.rx-ugc-msg button,.rx-ugc button.rx-ugc-b{cursor:pointer;height:30px;padding:0 12px;border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:var(--rx-text-strong);border-radius:var(--rx-r2);font:600 12px var(--rx-font)}
.rx-ugc button.rx-ugc-b:hover{background:var(--rx-hover)}
.rx-ugc-busy{position:absolute;left:10px;top:10px;z-index:3;display:inline-flex;align-items:center;gap:6px;font-size:12px;color:var(--rx-text-muted);background:var(--rx-surface-0);border:1px solid var(--rx-line);border-radius:var(--rx-pill);padding:4px 10px}
.rx-ugc-busy::before{content:"";width:10px;height:10px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:rx-spin .8s linear infinite}
.rx-ugc-busy[hidden]{display:none}
.rx-ugc-side{display:flex;flex-direction:column;gap:12px;min-width:0}
.rx-ugc-add{display:flex;gap:8px}
.rx-ugc-add textarea{flex:1;min-width:0;min-height:34px;height:34px;resize:vertical;box-sizing:border-box;padding:7px 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:var(--rx-text-strong);font:13px var(--rx-font)}
.rx-ugc-add button{cursor:pointer;height:34px;padding:0 16px;border:0;border-radius:var(--rx-r2);background:var(--rx-primary);color:var(--rx-on-primary);font:700 13px var(--rx-font)}
.rx-ugc-err{font-size:12px;color:var(--rx-text-muted);min-height:0}
.rx-ugc-err:empty{display:none}
.rx-ugc-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px;max-height:260px;overflow:auto}
.rx-ugc-list li{display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:var(--rx-r2);background:var(--rx-surface-2)}
.rx-ugc-list li.rx-off{opacity:.55}
.rx-ugc-list img,.rx-ugc-list .rx-ph{width:40px;height:40px;border-radius:var(--rx-r1);flex:none;background:var(--rx-surface-3)}
.rx-ugc-list .rx-nm{flex:1;min-width:0}
.rx-ugc-list .rx-nm a{display:block;color:var(--rx-text-strong);font-weight:600;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rx-ugc-list .rx-nm span{font-size:12px;color:var(--rx-text-muted)}
.rx-ugc-list .rx-bad .rx-nm span{color:var(--rx-warn)}
.rx-ugc-list input{width:16px;height:16px;accent-color:var(--rx-text-strong)}
.rx-ugc-list .rx-rm{cursor:pointer;border:0;background:none;color:var(--rx-text-muted);font-size:18px;padding:0 4px}
.rx-ugc-empty{color:var(--rx-text-muted);font-size:12px;padding:6px 0}
.rx-ugc-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.rx-ugc-row>b{flex:0 0 58px;font-weight:700;color:var(--rx-text-strong)}
.rx-ugc-seg{display:inline-flex;padding:2px;gap:2px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-pill);background:var(--rx-surface-0)}
.rx-ugc-seg button{cursor:pointer;border:0;background:none;color:var(--rx-text);font:600 12px/1 var(--rx-font);padding:6px 11px;border-radius:var(--rx-pill)}
.rx-ugc-seg button[aria-pressed=true]{background:var(--rx-primary);color:var(--rx-on-primary)}
.rx-ugc-sw{display:inline-flex;gap:4px;flex-wrap:wrap;align-items:center}
.rx-ugc-sw button{cursor:pointer;width:22px;height:22px;border-radius:50%;border:1px solid var(--rx-line-strong);padding:0}
.rx-ugc-sw button[aria-pressed=true]{outline:2px solid var(--rx-text-strong);outline-offset:2px}
.rx-ugc-sw .rx-keep{width:auto;border-radius:var(--rx-pill);padding:0 9px;font:600 12px var(--rx-font);background:var(--rx-surface-0);color:var(--rx-text)}
.rx-ugc-sw input[type=color]{width:26px;height:24px;border:0;padding:0;background:none;cursor:pointer}
.rx-ugc-tip{font-size:12px;color:var(--rx-text-muted)}
.rx-ugc :focus-visible{outline:2px solid var(--rx-brand);outline-offset:2px}
.rx-ugc-inline .rx-ugc-stage{min-height:400px}
@media (max-width:760px){.rx-ugc{grid-template-columns:100%}.rx-ugc-stage{min-height:340px}}
`;

const read = { ttl: 600_000, retry429: false } as const;
type Bad = { id: number; why: string };
type Row = TestItem & { bad?: string };

/** Names and asset types for asset ids: one catalog details POST for all; ids it does not know get an economy GET each (10 at most). */
async function resolveAssets(ids: number[]): Promise<Map<number, { name: string; assetTypeId: number }>> {
  const out = new Map<number, { name: string; assetTypeId: number }>();
  if (!ids.length) return out;
  const r = await rbx<{ data?: { id: number; name?: string; itemType?: string; assetType?: number }[] }>("https://catalog.roblox.com/v1/catalog/items/details", {
    method: "POST", body: { items: ids.map((id) => ({ itemType: "Asset", id })) }, ttl: 600_000, retry429: false }).catch(() => ({ data: [] }));
  for (const d of r.data ?? []) if (d?.itemType === "Asset" && d.assetType) out.set(d.id, { name: d.name ?? `Asset ${d.id}`, assetTypeId: d.assetType });
  for (const id of ids.filter((i) => !out.has(i)).slice(0, 10)) {
    const e = await rbx<{ Name?: string; AssetTypeId?: number }>(`https://economy.roblox.com/v2/assets/${id}/details`, read).catch(() => null);
    if (e?.AssetTypeId) out.set(id, { name: e.Name ?? `Asset ${id}`, assetTypeId: e.AssetTypeId });
  }
  return out;
}

/** Every avatar part of a bundle (from its own outfit, which carries the asset types). */
async function bundleParts(id: number): Promise<Row[]> {
  const d = await rbx<{ name?: string; items?: { id: number; type: string; name?: string }[] }>(`https://catalog.roblox.com/v1/bundles/${id}/details`, read);
  const outfit = d.items?.find((i) => i.type === "UserOutfit");
  if (outfit) {
    const o = await getOutfitFull(outfit.id).catch(() => null);
    if (o?.assets?.length) return o.assets.map((a) => ({ id: a.id, name: a.name || `Asset ${a.id}`, assetTypeId: a.assetType?.id ?? 0, on: true, from: id }));
  }
  const ids = (d.items ?? []).filter((i) => i.type === "Asset").map((i) => i.id);
  const m = await resolveAssets(ids);
  return ids.map((a) => ({ id: a, name: m.get(a)?.name ?? `Asset ${a}`, assetTypeId: m.get(a)?.assetTypeId ?? 0, on: true, from: id }));
}

export type Tester = { el: HTMLElement; add(refs: Ref[]): Promise<void>; refs(): Ref[]; destroy(): void };

/** The tester UI in `host` (the Avatar Studio tab, or the dialog). */
export function mountTester(host: HTMLElement, opts: { refs?: Ref[]; inline?: boolean } = {}): Tester {
  injectStyle("rx-ugc-css", CSS);
  const items: Row[] = [];
  let baseMode: "me" | "plain" = "me", rig: Rig | null = null, color: string | null = null;
  let me: V2Avatar | null = null, meP: Promise<V2Avatar | null> | null = null;
  let seq = 0, timer = 0, handle: ViewerHandle | null = null, dead = false;

  const stage = h("div", { class: "rx-ugc-stage", "data-rx": "ugc-stage" });
  const busy = h("span", { class: "rx-ugc-busy", hidden: true, role: "status" }, "Building…");
  stage.append(busy);
  const input = h("textarea", { rows: 1, placeholder: "Asset ids, item or bundle links", "aria-label": "Asset ids, item or bundle links (several at once: one per line or separated by spaces)", spellcheck: "false" });
  const addBtn = h("button", { type: "submit" }, "Add");
  const form = h("form", { class: "rx-ugc-add" }, input, addBtn);
  const err = h("div", { class: "rx-ugc-err", role: "status" });
  const list = h("ul", { class: "rx-ugc-list", "aria-label": "Items on the test avatar" });
  const tip = h("div", { class: "rx-ugc-tip" });

  const seg = <T extends string>(label: string, choices: [T, string][], get: () => T, set: (v: T) => void) => {
    const box = h("span", { class: "rx-ugc-seg", role: "group", "aria-label": label });
    const paint = () => { for (const b of box.children) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.v === get())); };
    for (const [v, text] of choices) box.append(h("button", { type: "button", "data-v": v, onclick: () => { set(v); paint(); schedule(); } }, text));
    paint();
    return box;
  };
  const baseSeg = seg("Body", [["me", "My avatar"], ["plain", "Mannequin"]], () => baseMode, (v) => { baseMode = v; });
  const rigSeg = seg("Rig", [["keep", "Keep"], ["R15", "R15"], ["R6", "R6"]], () => rig ?? "keep", (v) => { rig = v === "keep" ? null : v as Rig; });
  const sw = h("span", { class: "rx-ugc-sw", role: "group", "aria-label": "Body colour" });
  const paintSw = () => { for (const b of sw.querySelectorAll<HTMLElement>("button")) b.setAttribute("aria-pressed", String((b.dataset.c || null) === color)); };
  const pick = (c: string | null) => { color = c; paintSw(); schedule(); };
  sw.append(h("button", { type: "button", class: "rx-keep", "data-c": "", title: "Keep the body colours", onclick: () => pick(null) }, "Keep"));
  for (const c of SKIN) sw.append(h("button", { type: "button", "data-c": c, title: "#" + c, "aria-label": "Body colour #" + c, style: { background: "#" + c }, onclick: () => pick(c) }));
  const custom = h("input", { type: "color", value: "#ffcc99", title: "Any colour", "aria-label": "Any body colour" });
  custom.addEventListener("change", () => pick(hex6(custom.value)));
  sw.append(custom);
  paintSw();
  const clear = h("button", { type: "button", class: "rx-ugc-b", onclick: () => { items.splice(0); paintList(); schedule(); } }, "Clear all");
  const copy = h("button", { type: "button", class: "rx-ugc-b" }, "Copy ids");
  copy.onclick = async () => {
    const ids = [...new Set(items.map((i) => i.from ? `bundle ${i.from}` : String(i.id)))].join(" ");
    try { await navigator.clipboard.writeText(ids); copy.textContent = "Copied"; } catch { copy.textContent = "Copy failed"; }
    setTimeout(() => { copy.textContent = "Copy ids"; }, 1500);
  };
  const side = h("div", { class: "rx-ugc-side" }, form, err, list,
    h("div", { class: "rx-ugc-row" }, h("b", null, "Body"), baseSeg),
    h("div", { class: "rx-ugc-row" }, h("b", null, "Rig"), rigSeg),
    h("div", { class: "rx-ugc-row" }, h("b", null, "Skin"), sw),
    tip,
    h("div", { class: "rx-ugc-row" }, clear, copy));
  const el = h("div", { class: "rx-ugc" + (opts.inline ? " rx-ugc-inline" : ""), "data-rx": "ugc-tester" }, stage, side);
  host.append(el);

  function paintList() {
    list.replaceChildren();
    if (!items.length) list.append(h("li", { class: "rx-ugc-empty" }, "Nothing yet. Paste ids or links above: shirts, pants, T-shirts, accessories, layered clothing, heads, faces, body parts or whole bundles."));
    for (const it of items) {
      const img = h("span", { class: "rx-ph" });
      void thumb("assets", it.id, "150x150").then((u) => { if (u) img.replaceWith(h("img", { src: u, alt: "", loading: "lazy" })); });
      const box = h("input", { type: "checkbox", title: "Wear this one", "aria-label": `Wear ${it.name}` }) as HTMLInputElement;
      box.checked = it.on; box.disabled = !!it.bad;
      box.onchange = () => { it.on = box.checked; li.classList.toggle("rx-off", !it.on); schedule(); };
      const kind = it.bad ?? (ASSET_NAME[it.assetTypeId] ?? `Type ${it.assetTypeId}`).replace(/([a-z])([A-Z])/g, "$1 $2") + (it.from ? ` · bundle ${it.from}` : "");
      const li = h("li", { class: (it.bad ? "rx-bad " : "") + (it.on ? "" : "rx-off"), "data-id": String(it.id) }, img,
        h("div", { class: "rx-nm" }, h("a", { href: `https://www.roblox.com/catalog/${it.id}/`, target: "_blank", rel: "noopener noreferrer", title: it.name }, it.name), h("span", null, kind)),
        box,
        h("button", { type: "button", class: "rx-rm", title: "Remove", "aria-label": `Remove ${it.name}`, onclick: () => { items.splice(items.indexOf(it), 1); paintList(); schedule(); } }, "×"));
      list.append(li);
    }
    paintTip();
  }
  const paintTip = () => { tip.textContent = layeredOnR6(look()) ? "Layered clothing does not show on R6 bodies: switch Rig to R15." : "Drag to turn, scroll to zoom. A preview only: your avatar is not changed."; };

  const look = (): Look => ({ base: baseMode === "me" ? me : null, items: items.filter((i) => !i.bad), rig, color });

  async function add(refs: Ref[]) {
    if (!refs.length) return;
    err.textContent = "Looking up " + refs.length + (refs.length === 1 ? " item…" : " items…");
    const bad: Bad[] = [];
    const assets = refs.filter((r) => r.kind === "asset").map((r) => r.id);
    const found = await resolveAssets(assets.filter((id) => !items.some((i) => i.id === id)));
    for (const r of refs) {
      if (r.kind === "bundle") {
        const parts = await bundleParts(r.id).catch(() => null);
        if (!parts?.length) { bad.push({ id: r.id, why: `Bundle ${r.id} not found` }); continue; }
        for (const p of parts) if (!items.some((i) => i.id === p.id)) items.push(previewable(p.assetTypeId) ? p : { ...p, on: false, bad: whyNot(p.assetTypeId) });
        continue;
      }
      if (items.some((i) => i.id === r.id)) continue;
      const f = found.get(r.id);
      const row: Row = { id: r.id, name: f?.name ?? `Asset ${r.id}`, assetTypeId: f?.assetTypeId ?? 0, on: true };
      if (!previewable(row.assetTypeId)) { row.bad = whyNot(row.assetTypeId); row.on = false; bad.push({ id: r.id, why: row.bad }); }
      items.push(row);
    }
    err.textContent = bad.length ? `${bad.length} could not be added to the model (see the list).` : "";
    paintList();
    schedule(0);
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const refs = parseRefs(input.value);
    if (!refs.length) { err.textContent = "No ids found: paste numbers or roblox.com item / bundle links."; return; }
    input.value = "";
    void add(refs);
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });

  function schedule(ms = 700) { paintTip(); clearTimeout(timer); timer = window.setTimeout(() => void render(), ms); }

  const message = (text: string, retry?: () => void) => {
    const st = h("div", { class: "rx-ugc-st" }, h("div", { class: "rx-ugc-msg" }, text, retry ? h("button", { type: "button", onclick: retry }, "Try again") : null));
    for (const c of [...stage.querySelectorAll(".rx-ugc-st")]) c.remove();
    stage.append(st);
    handle?.destroy(); handle = null;
  };

  async function render() {
    if (dead) return;
    const my = ++seq;
    busy.hidden = false;
    try {
      if (baseMode === "me" && !me) {
        meP ??= viewerId().then((uid) => uid ? rbx<V2Avatar>(`https://avatar.roblox.com/v2/avatar/users/${uid}/avatar`, { ttl: 300_000, retry429: false }) : null).catch(() => null);
        me = await meP;
        if (!me && my === seq) { meP = null; throw new ApiError(401, "not logged in"); }
      }
      const { avatar } = composeLook(look());
      const viewer = await loadViewer();
      if (my !== seq || dead) return;
      const st = h("div", { class: "rx-ugc-st rx-next" });
      stage.append(st);
      const prev = handle;
      const hd = viewer.mountViewer(st, renderBody(avatar), { rateLimitUi: !prev });
      handle = hd;
      if (!prev) st.classList.remove("rx-next");
      await hd.ready;
      if (my !== seq) return;
      for (const c of [...stage.querySelectorAll(".rx-ugc-st")]) if (c !== st) c.remove();
      st.classList.remove("rx-next");
      if (prev && prev !== hd) prev.destroy();
      busy.hidden = true;
    } catch (e) {
      if (my !== seq) return;
      busy.hidden = true;
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 401 || status === 403) return message(plainNote("login"));
      if (status === 429) return message(plainNote("rate", (e as ApiError).retryAfter), () => void render());
      const x = asAvatar3dError(e);
      message(plainNote(x.kind, x.retryAfter), x.kind === "error" || x.kind === "rate" ? () => void render() : undefined);
    }
  }

  paintList();
  if (opts.refs?.length) void add(opts.refs); else schedule(0);
  setTimeout(() => input.focus({ preventScroll: true }), 0);
  return {
    el, add,
    refs: () => { const seen = new Set<string>(), out: Ref[] = []; for (const i of items) { const r: Ref = i.from ? { id: i.from, kind: "bundle" } : { id: i.id, kind: "asset" }; if (!seen.has(r.kind + r.id)) { seen.add(r.kind + r.id); out.push(r); } } return out; },
    destroy() { dead = true; seq++; clearTimeout(timer); handle?.destroy(); handle = null; el.remove(); },
  };
}

// ── the dialog (item pages, /my/avatar#rx-ugc) ───────────────────────────────
let open: { back: HTMLElement; tester: Tester; close: () => void } | null = null;

/** Open the tester as a dialog (one at a time: a second call adds its items to the open one). */
export function openTester(refs: Ref[] = []): void {
  if (open?.back.isConnected) { void open.tester.add(refs); return; }
  const x = h("button", { type: "button", class: "rx-ugc-x", title: "Close", "aria-label": "Close UGC Tester" }, "×");
  const body = h("div", null);
  const dlg = h("div", { class: "rx-ugc-dlg", role: "dialog", "aria-modal": "true", "aria-label": "UGC Tester" },
    h("div", { class: "rx-ugc-head" }, h("h3", null, "UGC Tester"), h("span", { class: "rx-ugc-note" }, "Try items on your avatar in 3D. Preview only: nothing is bought or worn."), x), body);
  const back = h("div", { class: "rx-ugc-back", id: "rx-ugc-modal" }, dlg);
  injectStyle("rx-ugc-css", CSS);
  document.body.append(back);
  const before = document.activeElement as HTMLElement | null;
  const tester = mountTester(body, { refs });
  const close = () => {
    if (open?.back !== back) return;
    open = null;
    document.removeEventListener("keydown", onKey, true);
    closeAnimated(back, { remove: true, backdrop: true, done: () => tester.destroy() });
    before?.focus?.({ preventScroll: true });
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) { e.preventDefault(); close(); } };
  document.addEventListener("keydown", onKey, true);
  back.addEventListener("mousedown", (e) => { if (e.target === back) close(); });
  x.onclick = close;
  open = { back, tester, close };
}
export const closeTester = (): void => open?.close();
