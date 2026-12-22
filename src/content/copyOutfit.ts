// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-118.js (MissingItemsModal ~8960-9100 / ~21480-21600: per-item ticks in the buy list, Purchase All vs Purchase Selected, total on the confirm button)
// "Copy outfit" panel (setting profile.copyOutfit). NOT a content script: an ES module (content/copyoutfit-ui.js) that
// content/profileOutfits.ts import()s on the click of its Copy outfit button / "..." menu item, and content/viewOutfits.ts on an
// outfit's Copy outfit button. Nothing is requested before that click.
// Reads (batched, cached): the target look (avatar v2 user avatar, or v3 outfit details), ONE catalog details POST for all items,
// is-owned per item for you (private, 60 s), bundle look-ups only for missing body parts / heads / animations (<= 8), your balance.
// Writes, only from real (isTrusted) clicks and only after a confirm that lists exactly what happens:
//  - Wear what I own: shared/avatarwear.ts planLook() + runSteps() (the same whitelisted avatar requests as the Avatar Studio).
//  - Buy missing: one confirm (per-line ticks, Limiteds unticked by default and bought from resale only when ticked), a second
//    confirm above 30 items or the user's Robux limit, then runPurchases() (shared/copyOutfit.ts): one line at a time, fresh
//    price/ownership/balance and account check before each, ONE purchase request per line, stop at the first problem, no retries.
import { closeAnimated, h, injectStyle } from "../shared/dom";
import { icon } from "../shared/icons";
import { ApiError, getCatalogDetails, getUser, rbx, thumb, type CatalogItem } from "../shared/api";
import { confirmDialog } from "../shared/confirm";
import { freshViewerId, hasPlus, viewerId } from "../shared/session";
import { loadSettings } from "../shared/settingsCore";
import { needsPlusLookup, resolveTier, type ShowFor, type Tier, type TierSetting } from "../shared/plus";
import { dialogPlusQuote, parseCurrency } from "../shared/buyhelpers";
import { checkOutfitName, createOutfitStep, describeDiff, lookFromAvatar, lookFromOutfit, COLOR_KEYS, type Look } from "../shared/avatareditor";
import { errMsg, planLook, runSteps } from "../shared/avatarwear";
import { getOutfitFull } from "../shared/outfitApi";
import * as Q from "../shared/quickbuy";
import * as C from "../shared/copyOutfit";
import { lastPaid, OWNED_UNREAD, payOnce, settled, whyNot } from "../shared/payOnce";

const CSS = `
.rx-co-ov{position:fixed;inset:0;z-index:100001;display:flex;align-items:flex-start;justify-content:center;padding:6vh 12px 0;background:var(--rx-scrim);animation:rx-fade-in var(--rx-dur-2) var(--rx-ease) both}
.rx-co-box{box-sizing:border-box;width:min(860px,100%);max-height:88vh;overflow:auto;overscroll-behavior:contain;padding:16px 20px 20px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);border:1px solid var(--rx-line);box-shadow:var(--rx-shadow-2);font:14px/1.4 var(--rx-font);animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
.rx-co-box *{box-sizing:border-box}
.rx-co-head{display:flex;align-items:center;gap:8px;margin-bottom:12px}
.rx-co-head h2{margin:0;font-size:20px;font-weight:700;color:var(--rx-text-strong);min-width:0;overflow-wrap:anywhere}
.rx-co-sub{color:var(--rx-text-muted);font-size:13px}
.rx-co-x{margin-left:auto;display:inline-flex;border:0;background:none;color:inherit;cursor:pointer;padding:4px;border-radius:50%}
.rx-co-x:hover{background:var(--rx-hover)}
.rx-co-top{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start;margin-bottom:14px}
.rx-co-pic{flex:none;width:180px;height:180px;border-radius:var(--rx-r3);background:var(--rx-surface-3);object-fit:contain}
.rx-co-info{flex:1;min-width:260px;display:flex;flex-direction:column;gap:10px}
.rx-co-meta{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px;color:var(--rx-text-muted)}
.rx-co-chip{display:inline-block;padding:2px 8px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text);font-weight:600;font-size:12px}
.rx-co-sw{display:inline-block;width:14px;height:14px;border-radius:3px;box-shadow:inset 0 0 0 1px var(--rx-line-strong);vertical-align:middle}
.rx-co-sum{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:0;padding:10px 12px;border-radius:var(--rx-r2);background:var(--rx-surface-2);box-shadow:inset 0 0 0 1px var(--rx-line)}
.rx-co-sum dt{color:var(--rx-text-muted)}
.rx-co-sum dd{margin:0;text-align:right;font-weight:600;color:var(--rx-text-strong);font-variant-numeric:tabular-nums}
.rx-co-sum .rx-co-ok{color:var(--rx-pos)}
.rx-co-sum .rx-co-bad{color:var(--rx-neg)}
.rx-co-acts{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.rx-co-btn{min-height:34px;padding:0 14px;border:0;border-radius:var(--rx-r2);font:600 14px var(--rx-font);cursor:pointer;background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:inset 0 0 0 1px var(--rx-line-strong)}
.rx-co-btn:hover:not(:disabled){background:var(--rx-hover)}
.rx-co-btn.rx-co-pri{background:var(--rx-primary);color:var(--rx-on-primary);box-shadow:none}
.rx-co-btn.rx-co-pri:hover:not(:disabled){filter:brightness(1.12);background:var(--rx-primary)}
.rx-co-btn:disabled{opacity:.55;cursor:default}
.rx-co-save{display:flex;flex-wrap:wrap;gap:6px 8px;align-items:center;font-size:13px}
.rx-co-save input[type=text]{min-width:0;width:220px;padding:5px 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-1);color:inherit;font:13px var(--rx-font)}
.rx-co-note{font-size:12px;color:var(--rx-text-muted);margin:0}
.rx-co-g{margin:14px 0 6px;font-size:14px;font-weight:700;color:var(--rx-text-strong)}
.rx-co-list{display:flex;flex-direction:column;gap:2px;margin:0;padding:0;list-style:none}
.rx-co-row{display:flex;align-items:center;gap:10px;padding:5px 6px;border-radius:var(--rx-r2);min-width:0}
.rx-co-row:hover{background:var(--rx-hover)}
.rx-co-row img,.rx-co-row .rx-co-ph{flex:none;width:40px;height:40px;border-radius:var(--rx-r1);background:var(--rx-surface-3);object-fit:contain}
.rx-co-nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong);text-decoration:none}
.rx-co-nm:hover{text-decoration:underline}
.rx-co-st{flex:none;font-size:12px;font-weight:600;padding:2px 8px;border-radius:var(--rx-pill);background:var(--rx-surface-3);color:var(--rx-text);font-variant-numeric:tabular-nums;white-space:nowrap}
.rx-co-st[data-s=owned],.rx-co-st[data-s=bought]{background:var(--rx-pos-soft);color:var(--rx-pos)}
.rx-co-st[data-s=offsale],.rx-co-st[data-s=unavailable],.rx-co-st[data-s=notsent],.rx-co-st[data-s=skipped]{color:var(--rx-text-muted)}
.rx-co-st[data-s=failed],.rx-co-st[data-s=unknown],.rx-co-st[data-s=unclear]{background:var(--rx-neg-soft);color:var(--rx-neg)}
.rx-co-msg{padding:24px 0;color:var(--rx-text-muted)}
.rx-co-err{color:var(--rx-neg);font-size:13px;margin:0}
.rx-co-err:empty{display:none}
.rx-co-box input[type=checkbox],#rx-confirm .rx-co-pick input{accent-color:var(--rx-text-strong)}
.rx-co-prog{margin-top:10px;padding:10px 12px;border-radius:var(--rx-r2);background:var(--rx-surface-2);box-shadow:inset 0 0 0 1px var(--rx-line)}
#rx-confirm .rx-co-pick{list-style:none;margin:8px 0 0;padding:0;max-height:40vh;overflow:auto}
#rx-confirm .rx-co-pick li{display:flex;align-items:center;gap:8px;padding:3px 0}
#rx-confirm .rx-co-pick label{display:flex;align-items:center;gap:8px;flex:1;min-width:0;cursor:pointer}
#rx-confirm .rx-co-pick .rx-co-pn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-confirm .rx-co-pick .rx-co-pp{flex:none;font-weight:600;font-variant-numeric:tabular-nums}
#rx-confirm .rx-co-tot{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin:10px 0 0;padding:8px 10px;border-radius:var(--rx-r2);background:var(--rx-surface-2)}
#rx-confirm .rx-co-tot dd{margin:0;text-align:right;font-weight:600;font-variant-numeric:tabular-nums}
#rx-confirm .rx-co-h{margin:12px 0 0;font-weight:700}
@media (max-width:600px){.rx-co-pic{width:120px;height:120px}}
`;

const R$ = (n: number) => (n === 0 ? "Free" : `R$ ${Math.round(n).toLocaleString("en-US")}`);
const LIMIT_BUNDLE_LOOKUPS = 8;

type Target = { title: string; sub: string; look: Look; items: C.TargetItem[]; pic: Promise<string | null> };
type State = {
  uid: number; outfitId: number | null; viewer: number | null; target: Target; lines: C.Line[];
  balance: number | null; tier: Tier | null; busy: boolean; cap: number;
  /** redraw totals, item statuses and button labels after a purchase */
  refresh?: () => void;
};

let open: HTMLElement | null = null;

/** Open the panel for a user's current look (outfitId omitted) or one of their saved outfits. */
export async function openCopy(uid: number, outfitId?: number | null): Promise<void> {
  injectStyle("rx-co-style", CSS);
  if (open?.isConnected) return;
  const body = h("div", null, h("div", { class: "rx-co-msg", role: "status" }, "Loading the outfit…"));
  const title = h("h2", { id: "rx-co-title" }, "Copy outfit");
  const close = () => { document.removeEventListener("keydown", esc, true); closeAnimated(open, { remove: true, backdrop: true }); open = null; };
  const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.getElementById("rx-confirm-bg")) { e.stopPropagation(); close(); } };
  const x = h("button", { type: "button", class: "rx-co-x", "aria-label": "Close", onclick: close }, icon("close", 18));
  const ov = h("div", { class: "rx-co-ov", "data-rx": "copy-outfit" },
    h("div", { class: "rx-co-box", role: "dialog", "aria-modal": "true", "aria-labelledby": "rx-co-title" }, h("div", { class: "rx-co-head" }, title, x), body));
  ov.addEventListener("mousedown", (e) => { if (e.target === ov && !st?.busy) close(); });
  open = ov;
  document.body.append(ov);
  document.addEventListener("keydown", esc, true);
  x.focus({ preventScroll: true });
  let st: State | null = null;
  try {
    st = await load(uid, outfitId ?? null);
    title.textContent = st.target.title;
    render(st, body);
  } catch (e) {
    body.replaceChildren(h("div", { class: "rx-co-msg" }, e instanceof ApiError && e.status === 429 ? "Roblox is rate-limiting right now. Try again in a minute." : `Could not load this outfit (${errMsg(e)}).`));
  }
}

// ── loading ──────────────────────────────────────────────────────────────────
async function getTarget(uid: number, outfitId: number | null): Promise<Target> {
  if (outfitId) {
    const full = await getOutfitFull(outfitId);
    const look = lookFromOutfit(full);
    return { title: `Copy outfit: ${full.name}`, sub: "Saved outfit", look, items: look.assets.map((a) => ({ id: a.id, name: a.name, typeId: a.assetType.id })), pic: thumb("users/outfits", outfitId, "420x420") };
  }
  const [raw, user] = await Promise.all([
    rbx<unknown>(`https://avatar.roblox.com/v2/avatar/users/${uid}/avatar`, { ttl: 60_000, retry429: false }),
    getUser(uid).catch(() => null),
  ]);
  const look = lookFromAvatar(raw);
  return { title: `Copy ${user?.displayName ?? "this"}'s outfit`, sub: "What they wear now", look,
    items: [...look.assets.map((a) => ({ id: a.id, name: a.name, typeId: a.assetType.id })), ...C.emotesOf(raw)], pic: thumb("users/avatar", uid, "420x420") };
}

/** Adds the line's key to `unclear` when its last payment had no clear answer and this read doesn't settle it. */
async function isOwned(viewer: number, kind: Q.Kind, id: number, unclear: Set<string>): Promise<boolean | null> {
  const key = C.lineKey(kind, id), last = await lastPaid(viewer, key), readAt = Date.now();
  const v = await rbx<unknown>(Q.ownedUrl(viewer, kind, id), { ttl: 60_000, fresh: last !== null, private: true, retry429: false }).catch(() => null);
  if (last?.done && !settled(last, readAt)) return true; // bought a moment ago: Roblox can still answer "not owned"
  if (last && !last.done && v !== true && (v !== false || !settled(last, readAt))) unclear.add(key);
  return typeof v === "boolean" ? v : null;
}

async function bundleRows(ids: number[]): Promise<Map<number, CatalogItem>> {
  const out = new Map<number, CatalogItem>();
  if (!ids.length) return out;
  const r = await rbx<{ data?: CatalogItem[] }>("https://catalog.roblox.com/v1/catalog/items/details", {
    method: "POST", body: { items: ids.map((id) => ({ itemType: "Bundle", id })) }, ttl: 300_000, retry429: false,
  }).catch(() => ({ data: [] as CatalogItem[] }));
  for (const it of r.data ?? []) out.set(it.id, it);
  return out;
}

async function plusTier(viewer: number | null): Promise<Tier | null> {
  const s = await loadSettings();
  if (s["buy.plusPrice"] === false) return null;
  const setting = (["auto", "off", "10", "20"].includes(String(s["plus.tier"])) ? String(s["plus.tier"]) : "auto") as TierSetting;
  if (setting === "off") return null;
  const showFor: ShowFor = s["plus.showFor"] === "always" ? "always" : "member";
  const member = viewer && needsPlusLookup(setting, showFor) ? await hasPlus(viewer).catch(() => null) : null;
  return resolveTier({ setting, hasPlus: member, showFor, detected: null });
}

async function load(uid: number, outfitId: number | null): Promise<State> {
  const [viewer, target, s] = await Promise.all([viewerId(), getTarget(uid, outfitId), loadSettings()]);
  const ids = target.items.map((i) => i.id), unclear = new Set<string>();
  const [rows, ownedList] = await Promise.all([
    getCatalogDetails(ids), // one batched POST (CSRF handled by rbx), cached 5 min
    viewer ? Promise.all(ids.map((id) => isOwned(viewer, "Asset", id, unclear))) : Promise.resolve(ids.map(() => null)),
  ]);
  const owned = new Map(ids.map((id, i) => [id, ownedList[i]]));
  let lines = C.buildLines(target.items, rows, owned);
  // parts sold only in bundles: one look-up per missing part not covered yet (the answer lists every part of the bundle)
  const covered = new Set<number>();
  const found: { id: number; name: string; assetIds: number[] }[] = [];
  for (const id of C.bundleCandidates(lines, LIMIT_BUNDLE_LOOKUPS)) {
    if (covered.has(id)) continue;
    const r = await rbx<{ data?: { id: number; name: string; bundleType?: string; items?: { id: number; type: string }[] }[] }>(
      `https://catalog.roblox.com/v1/assets/${id}/bundles?limit=10`, { ttl: 600_000, retry429: false }).catch(() => null);
    const b = r?.data?.find((x) => x && x.bundleType !== "UserOutfit" && Number.isSafeInteger(x.id));
    if (!b) continue;
    const assetIds = (b.items ?? []).filter((i) => i.type === "Asset").map((i) => i.id);
    assetIds.forEach((a) => covered.add(a));
    if (!found.some((f) => f.id === b.id)) found.push({ id: b.id, name: b.name, assetIds });
  }
  if (found.length) {
    const [brows, bowned] = await Promise.all([bundleRows(found.map((f) => f.id)), viewer ? Promise.all(found.map((f) => isOwned(viewer, "Bundle", f.id, unclear))) : Promise.resolve(found.map(() => null))]);
    lines = C.attachBundles(lines, found.map((f, i) => ({ ...f, row: brows.get(f.id) ?? null, owned: bowned[i] })));
  }
  for (const l of lines) if (unclear.has(l.key)) l.status = "unclear";
  const [balance, tier] = await Promise.all([viewer ? readBalance(viewer) : Promise.resolve(null), plusTier(viewer)]);
  const cap = Number(s["profile.copyOutfitCap"]);
  return { uid, outfitId, viewer, target, lines, balance, tier, busy: false, cap: Number.isFinite(cap) && cap > 0 ? cap : 1000 };
}

const readBalance = async (viewer: number) =>
  parseCurrency(await rbx<unknown>(`https://economy.roblox.com/v1/users/${viewer}/currency`, { ttl: 0, fresh: true, retry429: false, private: true }).catch(() => null));

// ── rendering ────────────────────────────────────────────────────────────────
function statusText(l: C.Line, tier: Tier | null): string {
  switch (l.status) {
    case "owned": return "✓ You own it";
    case "free": return "Free";
    case "onsale": {
      const q = l.price ? dialogPlusQuote({ price: l.price, tier, resale: false, alreadyDiscounted: false }) : null;
      return q ? `${R$(l.price!)} · ${q.assumed ? "~" : ""}${R$(q.plus)} Plus` : R$(l.price!);
    }
    case "limited": return l.price ? `Limited · resale ${R$(l.price)}` : "Limited · no listing";
    case "offsale": return "Off sale";
    case "inbundle": return "In bundle below";
    case "unavailable": return "Not available";
    case "unclear": return "Payment unclear";
    default: return "?";
  }
}
const itemHref = (l: C.Line) => `https://www.roblox.com/${l.kind === "Bundle" ? "bundles" : "catalog"}/${l.id}`;
function row(l: C.Line, tier: Tier | null): HTMLElement {
  const img = h("img", { alt: "", loading: "lazy", decoding: "async" });
  if (l.kind === "Asset") void thumb("assets", l.id, "150x150").then((u) => { if (u) img.src = u; });
  return h("li", { class: "rx-co-row", "data-key": l.key },
    l.kind === "Asset" ? img : h("span", { class: "rx-co-ph" }), // bundles: api.ts has no batched bundle-thumbnail kind, so a plain tile
    h("a", { class: "rx-co-nm", href: itemHref(l), target: "_blank", rel: "noopener", title: l.name }, l.kind === "Bundle" ? `${l.name} (bundle, ${l.covers} part${l.covers === 1 ? "" : "s"})` : l.name),
    h("span", { class: "rx-co-st", "data-s": l.status }, statusText(l, tier)));
}

function plusFn(tier: Tier | null): C.PlusFn | null {
  return tier ? (price) => { const q = dialogPlusQuote({ price, tier, resale: false, alreadyDiscounted: false }); return q && { plus: q.plus, assumed: q.assumed }; } : null;
}

function summary(st: State, t: C.Totals): (Node | null)[] {
  const dl: (Node | null)[] = [h("dt", null, "You own"), h("dd", { class: t.owned === t.items ? "rx-co-ok" : "" }, `${t.owned} of ${t.items}`)];
  dl.push(h("dt", null, "Missing on sale"), h("dd", null, t.missing.length ? `${t.missing.length} item${t.missing.length === 1 ? "" : "s"}, ${R$(t.missingRobux)}` : "None"));
  if (t.plusRobux !== null && t.missing.length) dl.push(h("dt", null, "With Plus (estimate)"), h("dd", null, `${t.plusAssumed ? "~" : ""}${R$(t.plusRobux)}`));
  if (t.limiteds.length) dl.push(h("dt", null, "Limiteds (resale, optional)"), h("dd", null, `${t.limiteds.length}`));
  if (st.balance !== null) {
    dl.push(h("dt", null, "Your balance"), h("dd", null, R$(st.balance)));
    if (t.missing.length) dl.push(h("dt", null, "Balance after"), t.after! >= 0 ? h("dd", null, R$(t.after!)) : h("dd", { class: "rx-co-bad" }, `R$ ${(-t.after!).toLocaleString("en-US")} short`));
  }
  if (t.cantBuy.length) dl.push(h("dt", null, "Can't be bought"), h("dd", null, `${t.cantBuy.length}: ${t.cantBuy.map((l) => l.name).slice(0, 3).join(", ")}${t.cantBuy.length > 3 ? "…" : ""}`));
  const unclear = st.lines.filter((l) => l.status === "unclear");
  if (unclear.length) dl.push(h("dt", null, "Payment unclear"), h("dd", null, `${unclear.map((l) => l.name).join(", ")}. It may still go through, so it can't be bought again yet. Open this again in about 10 minutes.`));
  return dl;
}

function render(st: State, body: HTMLElement): void {
  const t = C.totals(st.lines, st.balance, plusFn(st.tier));
  const look = st.target.look;
  const pic = h("img", { class: "rx-co-pic", alt: "Outfit picture" });
  void st.target.pic.then((u) => { if (u) pic.src = u; });
  const swatches = look.colors ? COLOR_KEYS.map((k) => h("span", { class: "rx-co-sw", title: `${k.replace("Color3", "")} ${look.colors![k]}`, style: { background: look.colors![k] } })) : [];
  const sc = look.scales;
  const meta = h("div", { class: "rx-co-meta" }, h("span", { class: "rx-co-chip" }, look.type ?? "?"), ...swatches,
    sc ? h("span", null, `Height ${Math.round(sc.height * 100)}% · Width ${Math.round(sc.width * 100)}% · Head ${Math.round(sc.head * 100)}% · Proportions ${Math.round(sc.proportion * 100)}% · Body type ${Math.round(sc.bodyType * 100)}%`) : null);

  const dlEl = h("dl", { class: "rx-co-sum", "data-rx": "co-totals" }, summary(st, t));

  const logged = !!st.viewer;
  const saveBox = h("input", { type: "checkbox", "data-rx": "co-save" }) as HTMLInputElement;
  const saveName = h("input", { type: "text", value: st.target.title.replace(/^Copy (outfit: )?/, "").replace(/'s outfit$/, "'s look").slice(0, 60), maxlength: "100", "aria-label": "Outfit name", disabled: true }) as HTMLInputElement;
  saveBox.addEventListener("change", () => { saveName.disabled = !saveBox.checked; });
  const err = h("p", { class: "rx-co-err", role: "alert" });
  const prog = h("div", { class: "rx-co-prog", hidden: true });
  const act = (label: string, data: string, fn: () => Promise<void>, primary = false, disabled = false) => {
    const b = h("button", { type: "button", class: `rx-co-btn${primary ? " rx-co-pri" : ""}`, "data-rx": data, disabled: disabled || !logged }, label) as HTMLButtonElement;
    b.addEventListener("click", (e) => {
      if (!e.isTrusted || st.busy) return; // only a real click starts anything that can change the account
      st.busy = true; err.textContent = "";
      for (const x of acts.querySelectorAll("button")) (x as HTMLButtonElement).disabled = true;
      void fn().catch((ex) => { err.textContent = `Something went wrong: ${errMsg(ex)}`; }).finally(() => {
        st.busy = false;
        for (const x of acts.querySelectorAll<HTMLButtonElement>("button")) x.disabled = !logged || x.dataset.off === "1";
      });
    });
    if (disabled) b.dataset.off = "1";
    return b;
  };
  const canBuy = t.missing.length > 0 || t.limiteds.some((l) => l.price);
  const acts = h("div", { class: "rx-co-acts" },
    act("Wear what I own", "co-wear", () => wearFlow(st, saveBox.checked ? saveName.value : null, err)),
    act(t.missing.length ? `Buy missing (${R$(t.missingRobux)})` : "Buy missing", "co-buy", () => buyFlow(st, prog, err, false, saveBox, saveName), true, !canBuy),
    act("Buy missing + wear", "co-buywear", () => buyFlow(st, prog, err, true, saveBox, saveName), false, !canBuy));
  st.refresh = () => {
    const n = C.totals(st.lines, st.balance, plusFn(st.tier));
    dlEl.replaceChildren(...summary(st, n).filter((x): x is Node => !!x));
    for (const l of st.lines) {
      const chip = body.querySelector<HTMLElement>(`[data-rx=co-items] [data-key="${l.key}"] .rx-co-st`);
      if (chip) { chip.dataset.s = l.status; chip.textContent = statusText(l, st.tier); }
    }
    const more = n.missing.length > 0 || n.limiteds.some((l) => l.price);
    const buy = acts.querySelector<HTMLButtonElement>("[data-rx=co-buy]")!;
    buy.textContent = n.missing.length ? `Buy missing (${R$(n.missingRobux)})` : "Buy missing";
    for (const b of acts.querySelectorAll<HTMLButtonElement>("[data-rx=co-buy],[data-rx=co-buywear]")) { b.dataset.off = more ? "" : "1"; if (!st.busy) b.disabled = !more; }
  };

  const groups = C.GROUP_ORDER.map((g) => [g, st.lines.filter((l) => l.group === g)] as const).filter(([, ls]) => ls.length);
  body.replaceChildren(
    h("div", { class: "rx-co-top" }, pic,
      h("div", { class: "rx-co-info" },
        h("div", { class: "rx-co-sub" }, st.target.sub), meta,
        dlEl,
        logged ? null : h("p", { class: "rx-co-note" }, "Log in to Roblox to see what you own, wear or buy."),
        acts,
        h("label", { class: "rx-co-save" }, saveBox, "Also save as a new outfit:", saveName),
        h("p", { class: "rx-co-note" }, "Every button asks first and lists exactly what it will change or buy. Emotes are listed for buying; equip them in the avatar editor."),
        err, prog)),
    ...groups.flatMap(([g, ls]) => [h("h3", { class: "rx-co-g" }, `${g} (${ls.length})`), h("ul", { class: "rx-co-list", "data-rx": "co-items" }, ls.map((l) => row(l, st.tier)))]));
}

// ── wear ─────────────────────────────────────────────────────────────────────
async function wearFlow(st: State, saveAs: string | null, err: HTMLElement): Promise<void> {
  if (saveAs !== null) { const bad = checkOutfitName(saveAs); if (bad) { err.textContent = bad; return; } }
  const owned = new Set(st.lines.filter((l) => l.kind === "Asset" && l.status === "owned").map((l) => l.id));
  let parts: ReturnType<typeof C.ownedLook> | null = null;
  const plan = await planLook(st.target.title, (cur) => (parts = C.ownedLook(st.target.look, owned, cur)).look,
    (out) => (saveAs !== null ? [createOutfitStep(saveAs, out)] : []));
  const p = parts as ReturnType<typeof C.ownedLook> | null;
  const lines = describeDiff(plan.diff);
  const ok = await confirmDialog({
    title: "Wear the items you own?",
    body: [
      h("ul", { "data-rx": "co-wear-diff" }, lines.map((l) => h("li", null, l))),
      p?.left.length ? h("div", { style: { marginTop: "8px" } }, `Left out, you don't own them (${p.left.length}): ${p.left.map((a) => a.name).join(", ")}`) : "",
      p?.kept.length ? h("div", { style: { marginTop: "6px" } }, `Kept from your avatar for those slots: ${p.kept.map((a) => a.name).join(", ")}`) : "",
      saveAs !== null ? h("div", { style: { marginTop: "6px" } }, `Then saved as a new outfit "${saveAs.trim()}".`) : "",
      h("div", { style: { marginTop: "8px", fontSize: "12px", opacity: ".8" } }, `Requests: ${plan.steps.map((s) => `${s.method} ${s.url.replace("https://avatar.roblox.com", "")}`).join(", ")}`),
    ],
    confirm: plan.diff.noop && saveAs === null ? "OK" : "Wear it", cancel: "Cancel",
  });
  if (!ok || (plan.diff.noop && saveAs === null)) return;
  const r = await runSteps(plan.steps, (id) => plan.out.assets.find((a) => a.id === id)?.name ?? `#${id}`);
  err.textContent = r.ok ? "" : r.report.filter((x) => !x.ok).map((x) => x.text).join(" ");
  const done = h("p", { class: "rx-co-note", role: "status", "data-rx": "co-wear-done" }, r.ok ? "Done: your avatar now wears the items you own from this outfit." : "Some changes did not go through (see above).");
  err.after(done);
}

// ── buy ──────────────────────────────────────────────────────────────────────
/** The one buy confirm: ticks per line (shop lines on, Limiteds off), live total, balance after. Resolves the chosen plan or null. */
async function chooseLines(st: State): Promise<C.BuyLine[] | null> {
  const t = C.totals(st.lines, st.balance);
  const excluded = new Set<string>(), resale = new Set<string>();
  const totalDd = h("dd"), afterDt = h("dt"), afterDd = h("dd");
  const tick = (l: C.Line, on: boolean, set: Set<string>, addWhenOn: boolean, label: string) => {
    const cb = h("input", { type: "checkbox", "data-key": l.key }) as HTMLInputElement;
    cb.checked = on;
    cb.addEventListener("change", () => { if (cb.checked === addWhenOn) set.add(l.key); else set.delete(l.key); update(); });
    return h("li", null, h("label", null, cb, h("span", { class: "rx-co-pn", title: l.name }, l.name)), h("span", { class: "rx-co-pp" }, label));
  };
  const shop = t.missing.map((l) => tick(l, true, excluded, false, R$(l.price ?? 0)));
  const lim = t.limiteds.filter((l) => l.price).map((l) => tick(l, false, resale, true, `resale ${R$(l.price!)}`));
  const update = () => {
    const plan = C.buyPlan(st.lines, excluded, resale), sum = C.planRobux(plan);
    totalDd.textContent = `${plan.length} item${plan.length === 1 ? "" : "s"}, ${R$(sum)}`;
    const after = st.balance === null ? null : st.balance - sum;
    afterDt.textContent = after === null || after >= 0 ? "Balance after" : "You need";
    afterDd.textContent = after === null ? "?" : after >= 0 ? R$(after) : `R$ ${(-after).toLocaleString("en-US")} more`;
    const yes = document.querySelector<HTMLButtonElement>("#rx-confirm .rx-cf-yes");
    if (yes) { yes.textContent = plan.length ? `Buy ${plan.length} for ${R$(sum)}` : "Nothing selected"; yes.disabled = !plan.length || (after !== null && after < 0); }
  };
  const body: (Node | string)[] = [
    h("div", null, "Each item is bought on its own, in this order. Before each one ROXTRA re-reads its price, whether you own it and your balance; it stops at the first problem or price change and never resends a purchase."),
    shop.length ? h("ul", { class: "rx-co-pick", "data-rx": "co-pick" }, shop) : "",
    lim.length ? h("div", { class: "rx-co-h" }, "Limiteds: bought from the cheapest reseller only if you tick them") : "",
    lim.length ? h("ul", { class: "rx-co-pick", "data-rx": "co-pick-limited" }, lim) : "",
    t.cantBuy.length ? h("div", { style: { marginTop: "8px", fontSize: "12px" } }, `Can't be bought (${t.cantBuy.length}): ${t.cantBuy.map((l) => l.name).join(", ")}`) : "",
    h("dl", { class: "rx-co-tot" }, h("dt", null, "Total"), totalDd, h("dt", null, "Your balance"), h("dd", null, st.balance === null ? "?" : R$(st.balance)), afterDt, afterDd),
  ];
  const pending = confirmDialog({ title: "Buy the missing items?", body, confirm: "Buy", cancel: "Cancel" });
  update();
  if (!(await pending)) return null;
  const plan = C.buyPlan(st.lines, excluded, resale);
  return plan.length ? plan : null;
}

let stopFlag = false;
async function buyFlow(st: State, prog: HTMLElement, err: HTMLElement, thenWear: boolean, saveBox: HTMLInputElement, saveName: HTMLInputElement): Promise<void> {
  const viewer = st.viewer;
  if (!viewer) return;
  const plan = await chooseLines(st);
  if (!plan) return;
  const why = C.overCap(plan, st.cap);
  if (why.length && !(await confirmDialog({ title: "That is a big purchase", body: [h("div", null, `Are you sure? ${why.join(" and ")}.`), h("div", { style: { marginTop: "6px" } }, `Total: ${R$(C.planRobux(plan))} for ${plan.length} items.`)], confirm: "Yes, buy them", cancel: "Cancel", danger: true }))) return;

  stopFlag = false;
  const rows = new Map(plan.map((l) => [l.key, h("span", { class: "rx-co-st", "data-s": "notsent" }, "Waiting")]));
  const stopBtn = h("button", { type: "button", class: "rx-co-btn", "data-rx": "co-stop", onclick: (e: Event) => { if (e.isTrusted) { stopFlag = true; stopBtn.disabled = true; stopBtn.textContent = "Stopping after this item…"; } } }, "Stop") as HTMLButtonElement;
  const head = h("div", { class: "rx-co-g", style: { marginTop: "0" } }, `Buying ${plan.length} item${plan.length === 1 ? "" : "s"}…`);
  prog.hidden = false;
  prog.replaceChildren(head, h("ul", { class: "rx-co-list", "data-rx": "co-progress" }, plan.map((l) => h("li", { class: "rx-co-row", "data-key": l.key }, h("span", { class: "rx-co-nm" }, l.name), rows.get(l.key)!))), h("div", { class: "rx-co-acts", style: { marginTop: "8px" } }, stopBtn));

  let readAt = 0;
  const res = await C.runPurchases(plan, viewer, {
    viewer: freshViewerId,
    quote: (l) => { readAt = Date.now(); return quote(viewer, l, readAt); },
    balance: () => readBalance(viewer),
    send: (r, l) => payOnce(viewer, l.key, readAt, async () => {
      try { return { status: 200, body: await rbx<unknown>(r.url, { method: "POST", body: r.body, ttl: 0, fresh: true, retry429: false, expectedViewer: viewer }) }; }
      catch (e) { return e instanceof ApiError ? { status: e.message === "Account changed" ? 401 : e.status, body: e.body } : { status: 0, body: null }; }
    }),
    newKey: () => crypto.randomUUID(),
    stopped: () => stopFlag,
    progress: (key, state, text) => { const r = rows.get(key); if (r) { r.dataset.s = state; r.textContent = text; } },
  });
  if (res.bought.length) window.dispatchEvent(new CustomEvent("navigation-update-user-currency")); // Roblox's own top bar re-reads the balance
  for (const k of [...res.bought, ...res.skipped]) { const l = st.lines.find((x) => x.key === k); if (l) { l.owned = true; l.status = "owned"; } }
  for (const l of st.lines) if (l.key === res.unknown) l.status = "unclear";
  // parts covered by a bundle that was just bought are owned now too
  for (const l of st.lines) if (l.via && (res.bought.includes(l.via) || res.skipped.includes(l.via))) { l.owned = true; l.status = "owned"; }
  head.textContent = res.reason ? `Bought ${res.bought.length} of ${plan.length}. ${res.reason}` : `Done: bought ${res.bought.length} of ${plan.length}${res.skipped.length ? ` (${res.skipped.length} already owned)` : ""}.`;
  if (res.failed || res.unknown) head.classList.add("rx-co-err");
  stopBtn.remove();
  st.balance = await readBalance(viewer);
  st.refresh?.();
  const wearNow = h("button", { type: "button", class: "rx-co-btn rx-co-pri", "data-rx": "co-wearnow" }, "Wear it now") as HTMLButtonElement;
  wearNow.addEventListener("click", (e) => { if (!e.isTrusted || st.busy) return; st.busy = true; void wearFlow(st, saveBox.checked ? saveName.value : null, err).finally(() => { st.busy = false; }); });
  prog.append(h("div", { class: "rx-co-acts", style: { marginTop: "8px" } }, wearNow));
  if (thenWear && !res.failed && !res.unknown && !res.stoppedByUser) await wearFlow(st, saveBox.checked ? saveName.value : null, err);
}

/** Fresh re-read of one line right before it is bought: details + ownership (+ the cheapest reseller for a ticked Limited). */
async function quote(viewer: number, l: C.BuyLine, readAt: number): Promise<C.Quote> {
  const [det, owned, last] = await Promise.all([
    rbx<unknown>(Q.detailsUrl(l.kind, l.id), { ttl: 0, fresh: true, retry429: false }),
    rbx<unknown>(Q.ownedUrl(viewer, l.kind, l.id), { ttl: 0, fresh: true, retry429: false }).catch(() => null),
    lastPaid(viewer, l.key),
  ]);
  if (owned === true) return { ok: false, owned: true, message: "" };
  if (owned !== false) return { ok: false, message: OWNED_UNREAD };
  if (last && !settled(last, readAt)) return { ok: false, owned: last.done, unclear: !last.done, message: whyNot(last) };
  if (!l.resale) {
    const r = l.kind === "Bundle" ? Q.offerFromBundle(det) : Q.offerFromAsset(det);
    if (!r.ok) return { ok: false, message: r.reason === "limited" ? "It is a Limited now. Nothing was bought." : r.reason === "offsale" ? "It went off sale. Nothing was bought." : r.reason === "experiences" ? "It is only sold inside experiences. Nothing was bought." : "Roblox did not return its price. Nothing was bought." };
    const o = r.offer;
    return { ok: true, owned: false, price: o.price, offer: o, request: (p, k) => Q.purchaseRequest(o, p, k) };
  }
  const cid = (det as { CollectibleItemId?: unknown } | null)?.CollectibleItemId;
  if (typeof cid !== "string") return { ok: false, message: "This Limited can only be bought on its item page. Nothing was bought." };
  const listing = C.cheapestListing(await rbx<unknown>(`https://apis.roblox.com/marketplace-sales/v1/item/${cid}/resellers?limit=10`, { ttl: 0, fresh: true, retry429: false }));
  if (!listing) return { ok: false, message: "No reseller has it for sale right now. Nothing was bought." };
  return { ok: true, owned: false, price: listing.price, request: (p, k) => C.resaleRequest(cid, listing, p, k) };
}
