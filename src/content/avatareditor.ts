// Adapted from RoValra (GPL-3.0) content/features/avatar/{advancedTab,filters,bodyColors}.js and features/games/actions/quickOutfits.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
// "Roxtra avatar tools" panel on /my/avatar. Self-contained: it does not read or change Roblox's editor grid or its item cards
// (Roblox Plus prices on those cards are another bundle, plus.ts). The only touch on the page is an optional click on the editor's own
// "redraw avatar" button after a confirmed change, so the preview matches.
// Read-only by default: current avatar summary, outfits manager, owned-item search. Nothing loads until the panel is opened;
// outfit details load 10 at a time on a click; owned items load one page per click (never more than 2 pages on their own).
// State-changing parts (wear outfit, multi-equip, save / replace outfit, scales and exact colours) exist only when their setting is on,
// and every one goes through a confirm card that lists exactly what will change and which requests will be sent.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { ApiError, getAuthedUserId, getCatalogDetails, getResaleData, rbx, thumb, type CatalogItem } from "../shared/api";
import { AVATAR_CSS, groupAssets, itemTile } from "../shared/avatarView";
import { classify } from "../shared/outfitMath";
import {
  AVATAR_URL, COLOR_KEYS, COLOR_LABEL, EDITABLE_SCALES, FALLBACK_SCALE_RULES, MAX_ACCESSORIES, MAX_LAYERED, RULES_URL, SCALE_KEYS,
  assertAllowedStep, autoLoadAllowed, buildPlan, checkOutfitName, colorsStep, costOf, createOutfitStep, describeDiff, diffLooks, errorText, filterItems,
  inventoryUrl, limitedValue, lookFromAvatar, lookFromOutfit, nameOfHex, outfitDetailsUrl, outfitsUrl, overwriteOutfitStep, parseColor,
  parseWearResult, scalesStep, typeChoices, validateScales, wearOutfitSteps, wearStep,
  type Colors, type Cost, type Diff, type Look, type OwnedItem, type Rules, type Scales, type Step, type WAsset,
} from "../shared/avatareditor";

const CSS = `
#rx-av{position:fixed;right:16px;bottom:16px;z-index:9999;font:13px system-ui,sans-serif;color:var(--color-content-default,#333)}
#rx-av .rx-pill{cursor:pointer;font-weight:700;padding:9px 16px;border-radius:99px;border:0;background:var(--color-selection-start,#335fff);color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.25)}
#rx-av .rx-panel{width:min(660px,calc(100vw - 32px));max-height:82vh;overflow:auto;border-radius:var(--rx-radius,12px);background:var(--color-surface-100,#f5f5f7);box-shadow:0 8px 30px rgba(0,0,0,.35);padding:12px}
#rx-av h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:8px;color:var(--color-content-emphasis,inherit)}
#rx-av h4{margin:12px 0 6px;font-size:13px}
#rx-av .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-av .rx-tabs{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px;border-bottom:1px solid var(--color-common-divider,rgba(128,128,128,.25))}
#rx-av .rx-tab{cursor:pointer;border:0;background:none;color:inherit;padding:6px 10px;font:inherit;font-weight:600;opacity:.65;border-bottom:2px solid transparent}
#rx-av .rx-tab.rx-on{opacity:1;border-bottom-color:var(--color-selection-start,#335fff)}
#rx-av .rx-sum{padding:8px 10px;margin-bottom:6px;border-radius:8px;background:var(--color-surface-200,rgba(128,128,128,.12));line-height:1.55}
#rx-av .rx-chips{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
#rx-av .rx-hint{font-size:12px;opacity:.7;margin:4px 0}
#rx-av .rx-btn{cursor:pointer;border:0;border-radius:8px;padding:6px 11px;font:inherit;font-weight:700;background:var(--color-selection-start,#335fff);color:#fff;margin:3px 6px 3px 0}
#rx-av .rx-btn.rx-sec{background:var(--color-surface-300,rgba(128,128,128,.25));color:inherit}
#rx-av .rx-btn.rx-danger{background:#d6453d}
#rx-av .rx-btn[disabled]{opacity:.5;cursor:default}
#rx-av input,#rx-av select{box-sizing:border-box;padding:5px 7px;border-radius:6px;border:1px solid var(--color-common-divider,rgba(128,128,128,.4));background:var(--color-surface-0,#fff);color:inherit;font:inherit;min-width:0}
#rx-av .rx-row{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0}
#rx-av .rx-row input[type=search],#rx-av .rx-row input[type=text]{flex:1 1 140px}
#rx-av .rx-outfit{display:flex;gap:10px;align-items:flex-start;border-top:1px solid var(--color-common-divider,rgba(128,128,128,.25));padding:8px 0}
#rx-av .rx-outfit img,#rx-av .rx-outfit .rx-ph{width:64px;height:64px;border-radius:8px;flex:none;background:var(--color-surface-300,rgba(128,128,128,.25))}
#rx-av .rx-oinfo{flex:1;min-width:0}
#rx-av .rx-oname{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-av .rx-diff{margin:4px 0 0;padding-left:16px;font-size:12px;line-height:1.5}
#rx-av .rx-item{display:flex;gap:10px;align-items:center;border-top:1px solid var(--color-common-divider,rgba(128,128,128,.25));padding:6px 0}
#rx-av .rx-item img,#rx-av .rx-item .rx-ph{width:44px;height:44px;border-radius:6px;flex:none;background:var(--color-surface-300,rgba(128,128,128,.25))}
#rx-av .rx-item .rx-meta{flex:1;min-width:0}
#rx-av .rx-item a{color:var(--color-content-link,#335fff);font-weight:600}
#rx-av .rx-colors{display:flex;flex-wrap:wrap;gap:10px}
#rx-av .rx-cpart{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:11px}
#rx-av .rx-cpart .rx-swatch{width:26px;height:26px}
#rx-av .rx-form{display:grid;grid-template-columns:130px 1fr;gap:6px 8px;align-items:center;margin-bottom:6px}
#rx-av .rx-confirm{border:2px solid #d6453d;border-radius:10px;padding:10px;margin:6px 0 10px;background:var(--color-surface-0,#fff)}
#rx-av .rx-confirm ul{margin:4px 0;padding-left:18px;line-height:1.5}
#rx-av .rx-confirm .rx-req{font-family:ui-monospace,monospace;font-size:11px;opacity:.85}
#rx-av .rx-err{color:#d6453d;font-weight:600}
#rx-av .rx-ok{color:#2e9e4f;font-weight:600}
#rx-av .rx-over{color:#b26a00;font-weight:600}
#rx-av .rx-full{color:#d6453d}
#rx-av .rx-more{margin-top:8px}
${AVATAR_CSS}
`;

const R = (n: number) => `R$ ${Math.round(n).toLocaleString()}`;
type Cfg = { wear: boolean; multi: boolean; save: boolean; body: boolean };
type St = {
  uid: number; rules: Rules | null; cur: Look | null; details: Map<number, CatalogItem>; rap: Map<number, number>; redraw: () => void;
  cfg: Cfg; plan: { add: Map<number, WAsset>; remove: Set<number> }; onPlan: () => void; refreshAll: () => Promise<void>; confirm: (c: ConfirmSpec) => void;
};
const st = {
  uid: 0, rules: null, cur: null, details: new Map(), rap: new Map(), cfg: { wear: false, multi: false, save: false, body: false },
  plan: { add: new Map(), remove: new Set() }, onPlan: () => {}, refreshAll: async () => {}, confirm: () => {},
  redraw: () => { document.querySelector<HTMLElement>(".redraw-avatar button")?.click(); },
} as St;

// ── data ─────────────────────────────────────────────────────────────────────
let rulesP: Promise<Rules | null> | null = null;
const ensureRules = (): Promise<Rules | null> => (rulesP ??= rbx<Rules>(RULES_URL, { ttl: 3_600_000 }).then((r) => (st.rules = r)).catch(() => null));
async function addDetails(ids: number[]) {
  const need = ids.filter((id) => !st.details.has(id));
  if (!need.length) return;
  for (const [id, d] of await getCatalogDetails(need)) st.details.set(id, d);
}
async function refreshAvatar(): Promise<Look> {
  st.cur = lookFromAvatar(await rbx<unknown>(AVATAR_URL, { ttl: 0 }));
  await addDetails(st.cur.assets.map((a) => a.id));
  return st.cur;
}
/** RAP for the worn classic Limiteds (resale-data, at most 12 calls). Collectibles have no RAP here and fall back to their cheapest listing. */
async function loadRap(assets: WAsset[]) {
  const ids = assets.filter((a) => { const r = st.details.get(a.id)?.itemRestrictions; return r?.some((x) => x === "Limited" || x === "LimitedUnique") && !st.rap.has(a.id); }).slice(0, 12).map((a) => a.id);
  await Promise.all(ids.map((id) => getResaleData(id).then((d) => { if (d.recentAveragePrice) st.rap.set(id, d.recentAveragePrice); }).catch(() => undefined)));
}
const errMsg = (e: unknown) => (e instanceof ApiError ? errorText(e.body, e.status === 429 ? "Rate limited by Roblox, try again in a minute." : e.message) : e instanceof Error ? e.message : String(e));

// ── confirm card (the only way a state-changing request can leave this file) ─
type ConfirmSpec = { title: string; lines: string[]; notes?: string[]; steps: Step[]; confirmLabel: string; nameOf?: (id: number) => string; after?: () => Promise<void> };
async function runSteps(steps: Step[], nameOf: (id: number) => string): Promise<{ ok: boolean; report: { ok: boolean; text: string }[] }> {
  const report: { ok: boolean; text: string }[] = [];
  let ok = true;
  for (const s of steps) {
    assertAllowedStep(s);
    try {
      const res = await rbx<unknown>(s.url, { method: s.method, body: s.body, ttl: 0, retry429: false });
      if (s.url.endsWith("/set-wearing-assets")) {
        const w = parseWearResult(res);
        if (!w.ok) { ok = false; report.push({ ok: false, text: `${s.label}: Roblox did not wear ${w.invalid.map(nameOf).join(", ") || "some items"} (not owned, off sale or not wearable).` }); continue; }
      }
      report.push({ ok: true, text: `${s.label}: done` });
    } catch (e) { ok = false; report.push({ ok: false, text: `${s.label}: failed, ${errMsg(e)}` }); break; }
  }
  return { ok, report };
}
function buildConfirm(host: HTMLElement) {
  st.confirm = (c: ConfirmSpec) => {
    const yes = h("button", { class: "rx-btn rx-danger", "data-rx": "confirm-yes" }, c.confirmLabel);
    const no = h("button", { class: "rx-btn rx-sec", "data-rx": "confirm-no" }, "Cancel");
    const result = h("div", { "data-rx": "confirm-result" });
    const card = h("div", { class: "rx-confirm", "data-rx": "confirm" },
      h("b", null, c.title),
      h("div", { class: "rx-hint" }, "This changes your Roblox account. Exactly this will happen:"),
      h("ul", null, ...c.lines.map((l) => h("li", null, l))),
      ...(c.notes ?? []).map((n) => h("div", { class: "rx-hint" }, n)),
      h("div", { class: "rx-hint" }, "Requests that will be sent, in order:"),
      h("ul", { class: "rx-req" }, ...c.steps.map((s) => h("li", null, `${s.method} ${s.url.replace("https://avatar.roblox.com", "")} (${s.label})`))),
      result, yes, no);
    no.onclick = () => host.replaceChildren();
    yes.onclick = async () => {
      yes.setAttribute("disabled", ""); no.setAttribute("disabled", "");
      result.replaceChildren(h("div", { class: "rx-hint" }, "Sending…"));
      const r = await runSteps(c.steps, c.nameOf ?? ((id) => `#${id}`));
      result.replaceChildren(...r.report.map((x) => h("div", { class: x.ok ? "rx-ok" : "rx-err", "data-rx": x.ok ? "step-ok" : "step-fail" }, x.text)));
      no.removeAttribute("disabled"); no.textContent = "Close";
      yes.remove();
      if (r.ok || r.report.some((x) => x.ok)) { try { await c.after?.(); await st.refreshAll(); st.redraw(); } catch { /* the write already happened; the list just stays stale */ } }
    };
    host.replaceChildren(card);
    card.scrollIntoView({ block: "nearest" });
  };
}

// ── small UI helpers ─────────────────────────────────────────────────────────
const chip = (t: string, cls = "") => h("span", { class: `rx-chip ${cls}` }, t);
const swatch = (hex: string, title: string) => h("span", { class: "rx-swatch", title, style: { background: hex } });
function pic(kind: "assets" | "users/outfits", id: number): HTMLElement {
  const ph = h("div", { class: "rx-ph" });
  thumb(kind, id, "150x150").then((u) => { if (u) ph.replaceWith(h("img", { src: u, alt: "", loading: "lazy" })); });
  return ph;
}
const typeLabel = (t: string | null) => t ?? "R6/R15 unknown";
const diffLine = (d: Diff) => d.noop ? "same as your avatar now" : [d.added.length && `+${d.added.length} to put on`, d.removed.length && `-${d.removed.length} to take off`, d.type && `${d.type.from} to ${d.type.to}`, (d.colors.length || d.scales.length) && "body differs"].filter(Boolean).join(" · ");

// ── 1. current avatar summary ────────────────────────────────────────────────
function summaryPane(): { el: HTMLElement; render: () => void } {
  const el = h("div", { "data-pane": "summary" });
  const render = () => {
    const cur = st.cur;
    if (!cur) { el.replaceChildren(h("div", { class: "rx-hint" }, "Loading your avatar…")); return; }
    const cost = costOf(cur.assets, st.details);
    const val = limitedValue(cur.assets, st.details, st.rap);
    const parts: Node[] = [];
    parts.push(h("div", { class: "rx-chips" },
      chip(typeLabel(cur.type), "rx-chip-type"), chip(`${cur.assets.length} worn items`),
      h("span", { class: "rx-chip", "data-rx": "cost" }, `Outfit cost ${R(cost.total)}`),
      h("span", { class: "rx-chip", "data-rx": "limited-value" }, val.lines.length ? `Limited value ${R(val.total)} (${val.lines.length} limited${val.lines.length === 1 ? "" : "s"})` : "No Limiteds worn")));
    parts.push(h("div", { class: "rx-sum", "data-rx": "cost-text" },
      `Buying everything at today's prices: ${R(cost.total)}${cost.exact ? "" : " or more"}. ${cost.text}.`,
      val.lines.length ? h("div", { class: "rx-hint" }, "Limited value uses RAP where Roblox has one, otherwise the cheapest listing: ", val.lines.map((l) => `${l.name} ${l.source === "none" ? "no data" : R(l.value) + (l.source === "rap" ? " RAP" : " listed")}`).join(" · ")) : null));
    for (const g of groupAssets(cur.assets)) {
      parts.push(h("h4", null, `${g.title} (${g.items.length})`), h("div", { class: "rx-grid rx-small" }, g.items.map((a) => itemTile(a, st.details.get(a.id)))));
    }
    if (cur.colors) {
      parts.push(h("h4", null, "Body colours"), h("div", { class: "rx-colors", "data-rx": "colors" },
        COLOR_KEYS.map((k) => h("div", { class: "rx-cpart" }, swatch(cur.colors![k], `${COLOR_LABEL[k]} ${cur.colors![k]}`), h("span", null, COLOR_LABEL[k]), h("span", { class: "rx-hint" }, cur.colors![k])))));
    }
    if (cur.scales) parts.push(h("h4", null, "Body scales"), h("div", { class: "rx-sum", "data-rx": "scales" }, SCALE_KEYS.map((k) => `${k} ${Math.round(cur.scales![k] * 100) / 100}`).join(" · ")));
    el.replaceChildren(...parts);
  };
  render();
  return { el, render };
}

// ── 2. outfits manager ───────────────────────────────────────────────────────
type OutRow = { id: number; name: string; look?: Look; cost?: Cost; diff?: Diff; open: boolean; busy: boolean; el: HTMLElement };
function outfitsPane(): { el: HTMLElement; render: () => void; reload: () => void } {
  const rows: OutRow[] = [];
  let token: string | null = null, started = false, busy = false, nonce = 0;
  const list = h("div", null), note = h("div", { class: "rx-hint" });
  const q = h("input", { type: "search", placeholder: "Search outfits by name", "data-rx": "outfit-search" }) as HTMLInputElement;
  const more = h("button", { class: "rx-btn rx-sec", "data-rx": "outfits-more" }, "Load more outfits");
  const detailsBtn = h("button", { class: "rx-btn rx-sec", "data-rx": "outfits-details" }, "Load item counts and cost (10 more)");
  const el = h("div", { "data-pane": "outfits" });
  const saveHost = h("div", null);

  const detail = async (row: OutRow) => {
    if (row.look || row.busy) return;
    row.busy = true;
    try { row.look = lookFromOutfit(await rbx<unknown>(outfitDetailsUrl(row.id), { ttl: 600_000, retry429: false })); }
    catch { row.busy = false; return; }
    row.busy = false;
  };
  const finish = async (batch: OutRow[]) => {
    await addDetails(batch.flatMap((r) => r.look?.assets.map((a) => a.id) ?? []));
    if (!st.cur) await refreshAvatar().catch(() => undefined);
    for (const r of batch) if (r.look) { r.cost = costOf(r.look.assets, st.details); if (st.cur) r.diff = diffLooks(st.cur, r.look); }
  };
  const loadDetails = async (batch: OutRow[]) => { await Promise.all(batch.map(detail)); await finish(batch); draw(); };

  const wear = async (r: OutRow) => {
    await refreshAvatar();
    await loadDetails([r]);
    if (!r.look || !st.cur) { note.textContent = `Could not load "${r.name}".`; return; }
    const steps = wearOutfitSteps(st.cur, r.look);
    const d = diffLooks(st.cur, r.look);
    st.confirm({ title: `Wear the outfit "${r.name}"`, lines: describeDiff(d), steps, confirmLabel: "Wear this outfit",
      notes: ["Items in the outfit that you no longer own, or that are off sale, are refused by Roblox and listed in the result."],
      nameOf: (id) => r.look?.assets.find((a) => a.id === id)?.name ?? `#${id}` });
  };
  const replace = async (r: OutRow) => {
    await refreshAvatar();
    await loadDetails([r]);
    if (!r.look || !st.cur) { note.textContent = `Could not load "${r.name}".`; return; }
    const d = diffLooks(r.look, st.cur); // outfit as it is now -> your avatar as it is now
    const step = overwriteOutfitStep(r.id, r.name, st.cur);
    st.confirm({ title: `Replace the outfit "${r.name}" with your current avatar`, lines: [`The outfit keeps its name "${r.name}" and now holds ${st.cur.assets.length} items (it held ${r.look.assets.length}).`, ...describeDiff(d, { add: "Added to the outfit", remove: "Removed from the outfit" })],
      steps: [step], confirmLabel: "Overwrite this outfit", notes: ["The old contents of this outfit are lost."],
      after: async () => { r.look = undefined; r.diff = undefined; r.cost = undefined; } });
  };

  const rowEl = (r: OutRow): HTMLElement => {
    const meta = r.look
      ? `${r.look.assets.length} items · ${r.cost ? R(r.cost.total) : "…"} · ${typeLabel(r.look.type)}`
      : "item count and cost: not loaded yet";
    const btns: Node[] = [h("button", { class: "rx-btn rx-sec", "data-rx": "outfit-details", onclick: async () => { r.open = !r.open; if (!r.look) await loadDetails([r]); else draw(); } }, r.open ? "Hide changes" : "What would change")];
    if (st.cfg.wear) btns.push(h("button", { class: "rx-btn", "data-rx": "outfit-wear", onclick: () => wear(r) }, "Wear…"));
    if (st.cfg.save) btns.push(h("button", { class: "rx-btn rx-sec", "data-rx": "outfit-replace", onclick: () => replace(r) }, "Replace with current look…"));
    const body: Node[] = [h("div", { class: "rx-oname", title: r.name }, r.name), h("div", { class: "rx-hint", "data-rx": "outfit-meta" }, meta, r.diff ? ` · ${diffLine(r.diff)}` : ""), ...btns];
    if (r.open && r.diff && r.look) body.push(h("ul", { class: "rx-diff", "data-rx": "outfit-diff" }, describeDiff(r.diff).map((l) => h("li", null, l)),
      r.cost ? h("li", { "data-rx": "outfit-cost-text" }, `Cost: ${r.cost.text}${r.cost.exact ? "" : " (a lower bound)"}`) : null));
    return h("div", { class: "rx-outfit", "data-outfit": String(r.id) }, pic("users/outfits", r.id), h("div", { class: "rx-oinfo" }, body));
  };
  function draw() {
    const needle = q.value.trim().toLowerCase();
    const shown = rows.filter((r) => !needle || r.name.toLowerCase().includes(needle));
    list.replaceChildren(...shown.map((r) => (r.el = rowEl(r))));
    const have = rows.filter((r) => r.look).length;
    note.textContent = started ? `${rows.length} outfit${rows.length === 1 ? "" : "s"} loaded${needle ? `, ${shown.length} match` : ""} · details for ${have}` : "";
    more.style.display = token ? "" : "none";
    detailsBtn.style.display = rows.some((r) => !r.look) ? "" : "none";
  }
  const load = async () => {
    if (busy) return; busy = true; started = true;
    const my = nonce;
    try {
      const uid = st.uid || (st.uid = await getAuthedUserId());
      const r = await rbx<{ data?: { id: number; name: string }[]; paginationToken?: string }>(outfitsUrl(uid, token), { ttl: 0, retry429: false });
      if (my !== nonce) return;
      for (const o of r.data ?? []) if (Number.isSafeInteger(o.id) && !rows.some((x) => x.id === o.id)) rows.push({ id: o.id, name: String(o.name ?? `Outfit ${o.id}`), open: false, busy: false, el: h("div") });
      token = r.paginationToken || null;
      note.textContent = "";
    } catch (e) { note.textContent = `Could not load outfits: ${errMsg(e)}`; }
    finally { busy = false; draw(); }
  };
  q.oninput = draw;
  more.onclick = load;
  detailsBtn.onclick = async () => {
    const batch = rows.filter((r) => !r.look).slice(0, 10);
    detailsBtn.setAttribute("disabled", "");
    await loadDetails(batch);
    detailsBtn.removeAttribute("disabled");
  };

  const toolbar: Node[] = [q, detailsBtn];
  if (st.cfg.save) {
    toolbar.push(h("button", { class: "rx-btn rx-sec", "data-rx": "outfit-save", onclick: async () => {
      await refreshAvatar();
      const cur = st.cur!;
      const name = h("input", { type: "text", placeholder: "Outfit name", value: "Roxtra look", "data-rx": "save-name", maxlength: "100" }) as HTMLInputElement;
      const go = h("button", { class: "rx-btn", "data-rx": "save-review" }, "Review…");
      const err = h("span", { class: "rx-err" });
      go.onclick = () => {
        const bad = checkOutfitName(name.value);
        if (bad) { err.textContent = bad; return; }
        err.textContent = "";
        const step = createOutfitStep(name.value, cur);
        st.confirm({ title: `Save your current look as a new outfit "${name.value.trim()}"`,
          lines: [`${typeLabel(cur.type)} avatar with ${cur.assets.length} items: ${cur.assets.map((a) => a.name).join(", ") || "none"}`, cur.colors ? `Body colours: ${COLOR_KEYS.map((k) => `${COLOR_LABEL[k]} ${cur.colors![k]}`).join(", ")}` : "Body colours: not loaded (left out)", cur.scales ? `Body scales: ${SCALE_KEYS.map((k) => `${k} ${Math.round(cur.scales![k] * 100) / 100}`).join(", ")}` : "Body scales: not loaded (left out)"],
          steps: [step], confirmLabel: "Create this outfit", notes: ["Uses one of your outfit slots. Roblox refuses with 'You already have the maximum number of outfits' when you are full."],
          after: async () => { saveHost.replaceChildren(); rows.length = 0; token = null; nonce++; busy = false; await load(); } });
      };
      saveHost.replaceChildren(h("div", { class: "rx-row" }, name, go, err));
    } }, "Save current look as new outfit…"));
  }
  el.append(h("div", { class: "rx-row" }, ...toolbar), saveHost, note, list, h("div", { class: "rx-more" }, more));
  return { el, render: () => { if (!started) load(); else { for (const r of rows) if (r.look && st.cur) r.diff = diffLooks(st.cur, r.look); draw(); } }, reload: () => { rows.length = 0; token = null; started = false; nonce++; busy = false; load(); } };
}

// ── 3. owned items search ────────────────────────────────────────────────────
type CatState = { token: string | null; pages: number; autoPages: number; loading: boolean; done: boolean };
function itemsPane(): { el: HTMLElement; render: () => void } {
  const items: OwnedItem[] = [];
  const cats = new Map<number, CatState>();
  const el = h("div", { "data-pane": "items" });
  const sel = h("select", { "data-rx": "item-category" }) as HTMLSelectElement;
  const q = h("input", { type: "search", placeholder: "Name or id", "data-rx": "item-q" }) as HTMLInputElement;
  const cr = h("input", { type: "search", placeholder: "Creator", "data-rx": "item-creator" }) as HTMLInputElement;
  const tf = h("select", { "data-rx": "item-type" }) as HTMLSelectElement;
  const list = h("div", { "data-rx": "item-list" }), note = h("div", { class: "rx-hint", "data-rx": "item-note" });
  const more = h("button", { class: "rx-btn rx-sec", "data-rx": "items-more" }, "Load more");
  let rulesDone = false;

  const fillSelects = () => {
    const ch = typeChoices(st.rules);
    sel.replaceChildren(h("option", { value: "" }, "Load a category…"), ...ch.map((g) => h("optgroup", { label: g.group }, g.types.map((t) => h("option", { value: String(t.id) }, t.name)))));
  };
  const loadedTypes = () => [...cats.keys()];
  const refreshTypeFilter = () => {
    const keep = tf.value;
    tf.replaceChildren(h("option", { value: "0" }, `All loaded categories (${cats.size})`), ...loadedTypes().map((id) => {
      const n = items.filter((i) => i.typeId === id)[0]?.typeName ?? sel.querySelector(`option[value="${id}"]`)?.textContent ?? String(id);
      return h("option", { value: String(id) }, n);
    }));
    if ([...tf.options].some((o) => o.value === keep)) tf.value = keep;
  };
  const typeName = (id: number) => (st.rules?.wearableAssetTypes ?? []).find((t) => t.id === id)?.name ?? typeChoices(st.rules).flatMap((g) => g.types).find((t) => t.id === id)?.name ?? `Type ${id}`;

  const loadPage = async (typeId: number, auto: boolean, cont = false): Promise<void> => {
    const c = cats.get(typeId) ?? { token: null, pages: 0, autoPages: 0, loading: false, done: false };
    cats.set(typeId, c);
    if (c.loading || c.done) return;
    if (auto && !cont && c.pages > 0) return; // already loaded once: further pages only through Load more
    if (auto) { if (!autoLoadAllowed(c.autoPages)) return; c.autoPages++; }
    c.loading = true; draw();
    try {
      const r = await rbx<{ avatarInventoryItems?: { itemId?: number; itemName?: string }[]; nextPageToken?: string }>(inventoryUrl(typeId, c.token), { ttl: 60_000, retry429: false });
      const raw = (r.avatarInventoryItems ?? []).filter((x) => Number.isSafeInteger(x.itemId) && (x.itemId as number) > 0);
      const info = await getCatalogDetails(raw.map((x) => x.itemId as number)).catch(() => new Map<number, CatalogItem>());
      for (const x of raw) {
        const id = x.itemId as number;
        if (items.some((i) => i.id === id && i.typeId === typeId)) continue;
        const d = info.get(id); if (d) st.details.set(id, d);
        items.push({ id, name: d?.name || x.itemName || `#${id}`, typeId, typeName: typeName(typeId), creator: d?.creatorName });
      }
      c.token = r.nextPageToken || null; c.pages++; c.done = !c.token;
    } catch (e) { note.textContent = `Could not load: ${errMsg(e)}`; c.done = false; }
    c.loading = false;
    // typed a search and nothing matched yet: one more page on its own, but never beyond MAX_AUTO_PAGES
    refreshTypeFilter(); draw();
    if (auto && c.token && !filterItems(items, { q: q.value, typeId, creator: cr.value }).length && (q.value.trim() || cr.value.trim())) await loadPage(typeId, true, true);
  };

  const row = (i: OwnedItem): HTMLElement => {
    const d = st.details.get(i.id);
    const c = d ? classify(d) : null;
    const p = !c ? "" : c.kind === "limited" ? `Limited · ${c.price ? R(c.price) : "no listing"}` : c.kind === "free" ? "Free" : c.kind === "onsale" ? R(c.price!) : "Off sale";
    const btns: Node[] = [];
    if (st.cfg.multi) {
      const added = st.plan.add.has(i.id) || st.cur?.assets.some((a) => a.id === i.id && !st.plan.remove.has(a.id));
      btns.push(h("button", { class: "rx-btn rx-sec", "data-rx": "plan-add", ...(added ? { disabled: true } : {}), onclick: () => { st.plan.add.set(i.id, { id: i.id, name: i.name, assetType: { id: i.typeId, name: i.typeName } }); st.plan.remove.delete(i.id); st.onPlan(); draw(); } }, added ? "In plan" : "+ Wear plan"));
    }
    return h("div", { class: "rx-item", "data-item": String(i.id) }, pic("assets", i.id),
      h("div", { class: "rx-meta" }, h("a", { href: `https://www.roblox.com/catalog/${i.id}`, target: "_blank", rel: "noopener" }, i.name), h("div", { class: "rx-hint" }, [i.typeName, i.creator && `by ${i.creator}`, p].filter(Boolean).join(" · "))), ...btns);
  };
  function draw() {
    const f = { q: q.value, typeId: Number(tf.value) || 0, creator: cr.value };
    const hits = filterItems(items, f);
    list.replaceChildren(...hits.slice(0, 150).map(row));
    const loading = [...cats.values()].some((c) => c.loading);
    note.textContent = !cats.size ? "Pick a category to load your owned items from it. Roblox limits how fast these lists can be read, so each category loads one page (up to 50 items) at a time."
      : `${hits.length} match${hits.length === 1 ? "" : "es"}${hits.length > 150 ? " (first 150 shown)" : ""} · ${items.length} items loaded from ${cats.size} categor${cats.size === 1 ? "y" : "ies"}${loading ? " · loading…" : ""}`;
    const c = f.typeId ? cats.get(f.typeId) : undefined;
    more.style.display = c && c.token ? "" : "none";
    if (!f.typeId && [...cats.values()].some((x) => x.token)) note.textContent += " · choose one category in the filter to load more of it";
  }
  sel.onchange = () => { const id = Number(sel.value); sel.value = ""; if (id) { loadPage(id, true).then(() => { tf.value = String(id); draw(); }); } };
  more.onclick = () => { const id = Number(tf.value); if (id) loadPage(id, false); };
  q.oninput = draw; cr.oninput = draw; tf.onchange = draw;
  el.append(h("div", { class: "rx-row" }, sel, tf), h("div", { class: "rx-row" }, q, cr), note, list, h("div", { class: "rx-more" }, more));
  fillSelects(); refreshTypeFilter(); draw();
  return { el, render: () => { if (!rulesDone) { rulesDone = true; ensureRules().then(() => { fillSelects(); draw(); }); } else draw(); } };
}

// ── 4a. multi-equip plan ─────────────────────────────────────────────────────
function planPane(): { el: HTMLElement; render: () => void } {
  const el = h("div", { "data-pane": "plan" });
  const render = () => {
    const cur = st.cur;
    if (!cur) { el.replaceChildren(h("div", { class: "rx-hint" }, "Loading your avatar…")); return; }
    const adds = [...st.plan.add.values()];
    const plan = buildPlan(cur.assets, adds, st.plan.remove, st.rules);
    const dirty = st.plan.add.size > 0 || st.plan.remove.size > 0;
    const acc = plan.limits.accessories, lay = plan.limits.layered;
    const parts: Node[] = [
      h("div", { class: "rx-sum" }, "Roblox's editor swaps an accessory of the same type for a new one. This plan sends your whole worn list in one request instead, so several of the same type can be worn together. ",
        h("span", { class: acc >= MAX_ACCESSORIES ? "rx-full" : "", "data-rx": "limit-acc" }, `Accessories ${acc}/${MAX_ACCESSORIES}`), " · ",
        h("span", { class: lay >= MAX_LAYERED ? "rx-full" : "", "data-rx": "limit-lay" }, `Layered clothing ${lay}/${MAX_LAYERED}`),
        h("div", { class: "rx-hint" }, `The ${MAX_ACCESSORIES} / ${MAX_LAYERED} limits are the ones the web editor code uses; Roblox's API docs list no limit, and the server answers "Failed to wear asset" or lists invalid ids when it refuses.`)),
    ];
    if (plan.beyondEditor.length) parts.push(h("div", { class: "rx-over", "data-rx": "beyond" }, `Beyond the editor's per-type rule: ${plan.beyondEditor.map((b) => `${b.name} ${b.count} (editor ${b.max})`).join(", ")}`));
    for (const e of plan.errors) parts.push(h("div", { class: "rx-err", "data-rx": "plan-error" }, `Skipped: ${e}`));
    parts.push(h("h4", null, "Worn now (tick to take off)"));
    parts.push(...cur.assets.map((a) => {
      const cb = h("input", { type: "checkbox", "data-rx": "plan-remove", "data-asset": String(a.id) }) as HTMLInputElement;
      cb.checked = st.plan.remove.has(a.id);
      cb.onchange = () => { cb.checked ? st.plan.remove.add(a.id) : st.plan.remove.delete(a.id); render(); };
      return h("label", { class: "rx-row" }, cb, `${a.name} `, h("span", { class: "rx-hint" }, a.assetType.name));
    }));
    parts.push(h("h4", null, `To put on (${adds.length})`));
    if (!adds.length) parts.push(h("div", { class: "rx-hint" }, "Nothing yet. Add items from the Items tab with + Wear plan."));
    parts.push(...adds.map((a) => h("div", { class: "rx-row", "data-rx": "plan-add-row" }, `${a.name} `, h("span", { class: "rx-hint" }, a.assetType.name),
      h("button", { class: "rx-btn rx-sec", onclick: () => { st.plan.add.delete(a.id); st.onPlan(); } }, "Remove"))));
    const review = h("button", { class: "rx-btn", "data-rx": "plan-review", ...(dirty ? {} : { disabled: true }) }, "Review and apply…");
    review.onclick = async () => {
      const fresh = await refreshAvatar();
      const p2 = buildPlan(fresh.assets, [...st.plan.add.values()], st.plan.remove, st.rules);
      const d = diffLooks(fresh, { ...fresh, assets: p2.assets });
      const step = wearStep(p2.assets, `Set worn items (${p2.assets.length})`);
      st.confirm({ title: "Wear this exact set of items", lines: [...describeDiff(d), `After this you wear ${p2.assets.length} items: accessories ${p2.limits.accessories}/${MAX_ACCESSORIES}, layered clothing ${p2.limits.layered}/${MAX_LAYERED}.`,
        ...p2.beyondEditor.map((b) => `More ${b.name} than the editor allows (${b.count}, editor ${b.max}): only the API accepts this.`), ...p2.errors.map((e) => `Not added: ${e}`)],
        steps: [step], confirmLabel: `Wear these ${p2.assets.length} items`, notes: ["Roblox replaces the whole worn list with this one. Items you do not own are refused and listed in the result."],
        nameOf: (id) => [...p2.assets, ...fresh.assets].find((a) => a.id === id)?.name ?? `#${id}`,
        after: async () => { st.plan.add.clear(); st.plan.remove.clear(); } });
    };
    parts.push(h("div", { class: "rx-row" }, review, dirty ? h("button", { class: "rx-btn rx-sec", onclick: () => { st.plan.add.clear(); st.plan.remove.clear(); st.onPlan(); } }, "Clear plan") : null));
    el.replaceChildren(...parts);
  };
  render();
  return { el, render };
}

// ── 4b. body scales and exact colours ────────────────────────────────────────
function bodyPane(): { el: HTMLElement; render: () => void } {
  const el = h("div", { "data-pane": "body" });
  const scaleIn = new Map<string, HTMLInputElement>(), colorIn = new Map<string, HTMLInputElement>();
  let allIn: HTMLInputElement | null = null;
  const render = () => {
    const cur = st.cur;
    if (!cur) { el.replaceChildren(h("div", { class: "rx-hint" }, "Loading your avatar…")); return; }
    ensureRules();
    const rules = st.rules?.scales ?? FALLBACK_SCALE_RULES;
    const parts: Node[] = [h("h4", null, "Body scales")];
    if (!cur.scales) parts.push(h("div", { class: "rx-hint" }, "Your scales could not be loaded."));
    else {
      const form = h("div", { class: "rx-form" });
      scaleIn.clear();
      for (const k of EDITABLE_SCALES) {
        const r = (st.rules?.scales?.[k] ?? rules[k]) as { min: number; max: number };
        const inp = h("input", { type: "text", value: String(Math.round(cur.scales[k] * 100) / 100), "data-rx": `scale-${k}`, inputmode: "decimal" }) as HTMLInputElement;
        scaleIn.set(k, inp);
        form.append(h("label", null, `${k} (${r.min} to ${r.max})`), inp);
      }
      form.append(h("label", null, "depth"), h("span", { class: "rx-hint" }, `${Math.round(cur.scales.depth * 100) / 100} (not editable here: Roblox publishes no range for it, so it is sent unchanged)`));
      const go = h("button", { class: "rx-btn", "data-rx": "scales-review" }, "Review scales…");
      const err = h("div", { class: "rx-err", "data-rx": "scales-error" });
      go.onclick = async () => {
        const v = validateScales(Object.fromEntries([...scaleIn].map(([k, i]) => [k, i.value])), cur.scales!, st.rules);
        err.replaceChildren(...v.errors.map((e) => h("div", null, e)));
        if (!v.ok) return;
        const fresh = await refreshAvatar();
        const base = fresh.scales ?? cur.scales!;
        const next: Scales = { ...base, ...Object.fromEntries(EDITABLE_SCALES.map((k) => [k, v.scales[k]])) } as Scales;
        const d = diffLooks({ ...fresh, scales: base }, { ...fresh, scales: next });
        if (!d.scales.length) { err.replaceChildren(h("div", null, "No scale differs from your avatar now.")); return; }
        st.confirm({ title: "Change body scales", lines: d.scales.map((s) => `${s.key}: ${Math.round(s.from * 100) / 100} to ${Math.round(s.to * 100) / 100}`), steps: [scalesStep(next)], confirmLabel: "Apply these scales",
          notes: ["All six scale values are sent together (depth is sent unchanged). Roblox may refuse scales for R6 avatars or accounts without permission."] });
      };
      parts.push(form, go, err);
    }
    parts.push(h("h4", null, "Exact body colours"));
    if (!cur.colors) parts.push(h("div", { class: "rx-hint" }, "Your body colours could not be loaded."));
    else {
      const palette = st.rules?.bodyColorsPalette ?? [];
      const form = h("div", { class: "rx-form" });
      colorIn.clear();
      allIn = h("input", { type: "text", placeholder: "e.g. #FF8800, 194, BrickColor 194", "data-rx": "color-all" }) as HTMLInputElement;
      form.append(h("label", null, "All parts"), allIn);
      for (const k of COLOR_KEYS) {
        const inp = h("input", { type: "text", value: cur.colors[k], "data-rx": `color-${k}` }) as HTMLInputElement;
        colorIn.set(k, inp);
        form.append(h("label", null, COLOR_LABEL[k]), h("span", { class: "rx-row" }, swatch(cur.colors[k], cur.colors[k]), inp, h("span", { class: "rx-hint" }, nameOfHex(cur.colors[k], palette) ?? "")));
      }
      const go = h("button", { class: "rx-btn", "data-rx": "colors-review" }, "Review colours…");
      const err = h("div", { class: "rx-err", "data-rx": "colors-error" });
      go.onclick = async () => {
        const pal = st.rules?.bodyColorsPalette ?? [];
        const errors: string[] = [];
        const next = { ...cur.colors! } as Colors;
        const all = allIn!.value.trim();
        const notes: string[] = [];
        if (all) { const p = parseColor(all, pal); if (!p.ok) errors.push(`All parts: ${p.error}`); else for (const k of COLOR_KEYS) next[k] = p.hex; }
        else for (const k of COLOR_KEYS) {
          const raw = colorIn.get(k)!.value.trim();
          if (raw === cur.colors![k]) continue;
          const p = parseColor(raw, pal);
          if (!p.ok) errors.push(`${COLOR_LABEL[k]}: ${p.error}`); else { next[k] = p.hex; if (p.brickColorId) notes.push(`${COLOR_LABEL[k]}: BrickColor ${p.brickColorId} ${p.name ?? ""} is ${p.hex}`); }
        }
        err.replaceChildren(...errors.map((e) => h("div", null, e)));
        if (errors.length) return;
        const fresh = await refreshAvatar();
        const base = fresh.colors ?? cur.colors!;
        const d = diffLooks({ ...fresh, colors: base }, { ...fresh, colors: next });
        if (!d.colors.length) { err.replaceChildren(h("div", null, "No colour differs from your avatar now.")); return; }
        st.confirm({ title: "Change body colours", lines: [...d.colors.map((c) => `${COLOR_LABEL[c.key]}: ${c.from} to ${c.to}`), ...notes], steps: [colorsStep(next)], confirmLabel: "Apply these colours", notes: ["All six colours are sent together; unchanged parts keep their current colour."] });
      };
      parts.push(form, go, err);
    }
    el.replaceChildren(...parts);
  };
  render();
  return { el, render };
}

// ── panel ────────────────────────────────────────────────────────────────────
function openPanel(panel: HTMLElement) {
  const confirmHost = h("div", null);
  buildConfirm(confirmHost);
  const body = h("div", null);
  const summary = summaryPane(), outfits = outfitsPane(), items = itemsPane();
  const plan = st.cfg.multi ? planPane() : null, bodyP = st.cfg.body ? bodyPane() : null;
  type Tab = { id: string; label: string; el: HTMLElement; render: () => void };
  const tabs: Tab[] = [
    { id: "summary", label: "My avatar", ...summary }, { id: "outfits", label: "Outfits", ...outfits }, { id: "items", label: "Owned items", ...items },
    ...(plan ? [{ id: "plan", label: "Wear plan", ...plan }] : []), ...(bodyP ? [{ id: "body", label: "Body", ...bodyP }] : []),
  ];
  const bar = h("div", { class: "rx-tabs" });
  const buttons = new Map<string, HTMLElement>();
  let active = "summary";
  const select = (id: string) => {
    active = id;
    buttons.forEach((b, k) => b.classList.toggle("rx-on", k === id));
    const t = tabs.find((x) => x.id === id)!;
    confirmHost.replaceChildren(); // a confirm card never survives a tab switch
    body.replaceChildren(t.el); t.render();
  };
  for (const t of tabs) { const b = h("button", { class: "rx-tab", "data-tab": t.id, onclick: () => select(t.id) }, t.label); buttons.set(t.id, b); bar.append(b); }
  st.onPlan = () => { plan?.render(); if (active === "items") items.render(); };
  st.refreshAll = async () => {
    await refreshAvatar();
    loadRap(st.cur!.assets).then(() => summary.render());
    summary.render(); plan?.render(); bodyP?.render();
    if (active === "outfits") outfits.render();
    if (active === "items") items.render();
  };
  panel.append(bar, confirmHost, body);
  select("summary");
  Promise.all([refreshAvatar(), ensureRules()]).then(async () => {
    summary.render(); plan?.render(); bodyP?.render();
    if (active === "outfits") outfits.render();
    await loadRap(st.cur!.assets); summary.render();
  }).catch((e) => body.prepend(h("div", { class: "rx-err" }, `Could not load your avatar: ${errMsg(e)}. Are you logged in?`)));
}

loadSettings().then((s) => {
  if (!s["avatar.tools"]) return;
  st.cfg = { wear: !!s["avatar.wearOutfit"], multi: !!s["avatar.multiEquip"], save: !!s["avatar.saveOutfit"], body: !!s["avatar.bodyAdvanced"] };
  injectStyle("roxtra-avatareditor", CSS);
  const root = h("div", { id: "rx-av" });
  const pill = h("button", { class: "rx-pill", "data-rx": "open" }, "Roxtra avatar tools");
  pill.onclick = () => {
    pill.remove();
    const panel = h("div", { class: "rx-panel", "data-rx": "panel" }, h("h3", null, "Roxtra avatar tools", h("button", { class: "rx-x", title: "Close", onclick: () => { panel.remove(); root.append(pill); } }, "×")));
    root.append(panel);
    openPanel(panel);
  };
  root.append(pill);
  document.body.append(root);
});
