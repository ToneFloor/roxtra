// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-97.js (Multiple Accessories equip toggle Ur ~4399-4460). Only the behaviour: RoGold replaces Roblox's editor; Roxtra lets Roblox's own editor do the click and corrects the list it sends. No RoGold backend, licence or branding.
// content/avatar-main.js: the ONLY Roxtra script in the PAGE's world (manifest world "MAIN", document_start, /my/avatar only). Inert until
// pages/avatar.ts says "on" (avatar.gridMulti). It wraps fetch and XMLHttpRequest for three avatar.roblox.com routes and nothing else:
//   GET v1/avatar, v2/avatar/avatar, v4/avatar -> remember what is worn (the "truth" and what Roblox's editor believes) and asset types
//   GET v1/avatar-rules              -> accessory / layered totals
//   PATCH v4/avatar (UpdateAssets; what Roblox's editor uses, live 2026-12-19), POST v1|v2 avatar/set-wearing-assets -> Roblox's editor sends its whole (possibly stale) list: shared/gridMerge.ts merge() keeps the other
//                                    accessories and turns a click on a worn extra into a take-off; Roblox's own request, CSRF and retry do the rest
//   POST asset wear/remove, outfit wear -> re-read the worn list afterwards
// It never adds a request of its own except that re-read (GET v2/avatar/avatar): after a non-list change, after a ROXTRA write,
// on a tab return, or once before Roblox's first write if its own read was missed. Nothing at page load. Page <-> extension: CustomEvents with string details only
// (GM_EVT + "-x" in: "on" | "refresh"; GM_EVT + "-p" out: JSON {t:"worn", ids, div, fix}); pages/avatar.ts validates every field.
import { GM_EVT, caps, merge, typeIn, type Item } from "../shared/gridMerge";

const AV = "https://avatar.roblox.com/";
const GET_RE = /^https:\/\/avatar\.roblox\.com\/(v1\/avatar|v2\/avatar\/avatar|v4\/avatar)(\?|$)/, RULES_RE = /^https:\/\/avatar\.roblox\.com\/v1\/avatar-rules(\?|$)/;
const INV_RE = /^https:\/\/avatar\.roblox\.com\/v1\/avatar-inventory(\?|$)/;
const WEAR_RE = /^https:\/\/avatar\.roblox\.com\/(v\d\/avatar\/set-wearing-assets|v4\/avatar)(\?|$)/, OTHER_RE = /^https:\/\/avatar\.roblox\.com\/v\d\/(avatar\/assets\/\d+\/(wear|remove)|outfits\/\d+\/wear)(\?|$)/;
let last: [string, string, boolean, number] | null = null, on = false, truth: Item[] | null = null, rv: number[] | null = null, rules: unknown = null;
const types = new Map<number, number>();
const oFetch = window.fetch;

const list = (x: unknown): Item[] | null => Array.isArray(x) ? x.filter((a): a is Item => !!a && typeof a === "object" && Number.isSafeInteger((a as Item).id)) : null;
function learn(l: Item[]) {
  for (const a of l) { const t = typeIn(a); if (t !== undefined) types.set(a.id, t); }
  // rv = what Roblox's editor last SENT. A later read (Redraw, thumbnails, ...) does not mean its editor took that list over: only its
  // first read sets rv, so a removal never takes off items Roblox's editor did not know were worn (live 2026-12-19: unequipping a 5th hat
  // dropped two other hats because a re-read had overwritten rv)
  truth = l; if (!rv) rv = l.map((a) => a.id);
}
function tell(fix: boolean) {
  if (!on || !truth || !rv) return;
  const ids = truth.map((a) => a.id), r = new Set(rv);
  const div = ids.length !== r.size || ids.some((id) => !r.has(id));
  document.dispatchEvent(new CustomEvent(GM_EVT + "-p", { detail: JSON.stringify({ t: "worn", ids, div, fix }) }));
}
/** The one request of our own: re-read what is worn (Roblox's belief is not touched). */
const refresh = (): Promise<unknown> => {
  last = null;
  return oFetch.call(window, AV + "v2/avatar/avatar", { credentials: "include" }).then((r) => r.json()).then((j) => { const l = list(worn(j)); if (l) { learn(l); tell(false); } }, () => 0);
};
/** Roblox's own read was missed (or not done yet): read once before its first write, never at page load. */
const needTruth = (method: string, url: string) => on && !truth && (method === "POST" || method === "PATCH") && WEAR_RE.test(url);
/** The worn list in an avatar read: v1 / v2 {assets}, v4 {avatarModel:{assets}}. */
const worn = (j: unknown) => { const o = j as { assets?: unknown; avatarModel?: { assets?: unknown } } | null; return o?.avatarModel?.assets ?? o?.assets; };

type Hook = { body: unknown; on403?: () => void; done: (status: number, json: unknown) => void };
const good = (s: number) => s >= 200 && s < 300;
const okWrite = (s: number, j: unknown) => good(s) && (j as { success?: unknown })?.success !== false;
/** Decide for one request; null = not ours (no wrapper work at all). */
function hook(method: string, url: string, body: unknown): Hook | null {
  if (method === "GET" && GET_RE.test(url)) return { body, done: (s, j) => { const l = good(s) && list(worn(j)); if (l) { learn(l); tell(false); } } };
  // the grid's own item lists: itemCategory {itemType 1 = asset, itemSubType = asset type} (live 2026-12-19), so a clicked card's type is known
  if (method === "GET" && INV_RE.test(url)) return { body, done: (s, j) => {
    const l = good(s) && (j as { avatarInventoryItems?: unknown })?.avatarInventoryItems;
    if (Array.isArray(l)) for (const it of l) { const c = it?.itemCategory; if (c?.itemType === 1 && Number.isSafeInteger(it.itemId) && typeof c.itemSubType === "number") types.set(it.itemId, c.itemSubType); }
  } };
  if (method === "GET" && RULES_RE.test(url)) return { body, done: (s, j) => { if (good(s) && j) rules = j; } };
  if (method === "POST" && OTHER_RE.test(url)) return { body, done: (s) => { if (good(s)) { rv = null; void refresh(); } } };
  if (!WEAR_RE.test(url) || typeof body !== "string" || method !== (url.includes("/v4/") ? "PATCH" : "POST")) return null;
  // the same body again right after a 403 = Roblox's retry after the CSRF handshake: send exactly what was planned the first time
  if (last && last[0] === body && Date.now() - last[3] < 5000) {
    const [, again, fixed] = last; last = null;
    return { body: again, done: (s, j) => { if (okWrite(s, j)) tell(fixed); else void refresh(); } };
  }
  let data: { assets?: unknown; assetIds?: unknown; avatarDefinition?: { updateAvatarModel?: { assets?: unknown } } };
  try { data = JSON.parse(body); } catch { return null; }
  // Roblox's editor (live 2026-12-19): PATCH v4/avatar {updateTypes:["UpdateAssets"], avatarDefinition:{updateAvatarModel:{assets:[{id}]}}}
  const um = data?.avatarDefinition?.updateAvatarModel, v4 = Array.isArray(um?.assets), v2 = !v4 && Array.isArray(data?.assets);
  const req = v4 ? list(um!.assets) : v2 ? list(data.assets) : Array.isArray(data?.assetIds) ? (data.assetIds as unknown[]).filter(Number.isSafeInteger).map((id) => ({ id: id as number })) : null;
  if (!req) return null;
  last = null;
  for (const a of req) { const t = typeIn(a); if (t !== undefined) types.set(a.id, t); }
  // v4 sends ids only: an unknown added item is the type Roblox swapped out for it (all dropped items of one type)
  if (truth && rv) {
    const r = new Set(rv), q = new Set(req.map((a) => a.id)), add = req.filter((a) => !r.has(a.id)), drop = new Set(rv.filter((id) => !q.has(id)).map((id) => types.get(id)));
    if (add.length === 1 && !types.has(add[0].id) && drop.size === 1) { const t = [...drop][0]; if (t !== undefined) types.set(add[0].id, t); }
  }
  const c = click && Date.now() - click[1] <= 4000 ? click[0] : 0;
  click = null;
  const m = on && truth ? merge(truth, rv ?? truth.map((a) => a.id), req, (id) => types.get(id), caps(rules as never), c) : null;
  // taken as the new state at once, so a quick second click (sent before this answer) is planned on top of this one
  truth = m ?? req; rv = req.map((a) => a.id);
  const out = m ? JSON.stringify(v4 ? { ...data, avatarDefinition: { ...data.avatarDefinition, updateAvatarModel: { ...um, assets: m } } } : v2 ? { ...data, assets: m } : { ...data, assetIds: m.map((a) => a.id) }) : body;
  return {
    body: out,
    on403: () => { last = [body, out, !!m, Date.now()]; },
    done: (s, j) => {
      if (okWrite(s, j)) tell(!!m);
      else if (s !== 403) void refresh(); // refused: re-read the truth (403 = Roblox's CSRF handshake; it sends the same list again with the token)
    },
  };
}

const abs = (u: string) => { try { return new URL(u, location.href).href; } catch { return ""; } };
const json = (t: unknown) => { if (typeof t !== "string") return t ?? null; try { return JSON.parse(t); } catch { return null; } };

// ── fetch ──
window.fetch = function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const req = input instanceof Request ? input : null, url = abs(req ? req.url : String(input));
  if (!url.startsWith(AV)) return oFetch.call(window, input, init);
  const method = String(init?.method ?? req?.method ?? "GET").toUpperCase();
  const go = async (): Promise<Response> => {
    let body: unknown = init?.body;
    if (body === undefined && req && (method === "POST" || method === "PATCH")) body = await req.clone().text();
    if (needTruth(method, url)) await refresh();
    const h = hook(method, url, body);
    if (!h) return oFetch.call(window, input, init);
    const changed = h.body !== body;
    let res: Response;
    try {
      res = await oFetch.call(window, changed && req ? new Request(req, { body: h.body as string }) : input, changed ? { ...init, body: h.body as string } : init);
    } catch (e) {
      h.done(0, null);
      throw e;
    }
    if (res.status === 403) h.on403?.();
    res.clone().json().then((j) => h.done(res.status, j), () => h.done(res.status, null));
    return res;
  };
  return go();
} as typeof fetch;

// ── XMLHttpRequest ──
const X = XMLHttpRequest.prototype, oOpen = X.open, oSend = X.send;
const seen = new WeakMap<XMLHttpRequest, { m: string; u: string; on403?: () => void }>(), wired = new WeakSet<XMLHttpRequest>();
X.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
  const u = abs(String(url));
  seen.set(this, { m: String(method).toUpperCase(), u });
  if (u.startsWith(AV) && !wired.has(this)) {
    wired.add(this);
    this.addEventListener("readystatechange", () => { if (this.readyState === 4 && this.status === 403) seen.get(this)?.on403?.(); });
  }
  return (oOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
} as typeof X.open;
X.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
  const m = seen.get(this);
  if (!m || !m.u.startsWith(AV)) return oSend.call(this, body);
  const run = () => {
    const h = hook(m.m, m.u, body);
    if (!h) return oSend.call(this, body);
    m.on403 = h.on403;
    this.addEventListener("loadend", () => {
      let j: unknown = null;
      try { j = this.responseType === "json" ? this.response : (this.responseType === "" || this.responseType === "text") ? json(this.responseText) : null; } catch { /* unreadable */ }
      h.done(this.status, j);
    }, { once: true });
    return oSend.call(this, h.body as XMLHttpRequestBodyInit);
  };
  if (needTruth(m.m, m.u)) { void refresh().then(run); return; }
  return run();
};

// which asset card the user really clicked (capture on window: before Roblox's own handlers); the next write is matched to it (4 s)
let click: [number, number] | null = null;
addEventListener("click", (e) => {
  if (!on || !e.isTrusted) return;
  const th = (e.target as Element | null)?.closest?.("li.item-card")?.querySelector("[data-thumbnail-target-id]"), id = Number(th?.getAttribute("data-thumbnail-target-id"));
  if (th && /^asset$/i.test(th.getAttribute("data-thumbnail-type") ?? "") && Number.isSafeInteger(id) && id > 0) click = [id, Date.now()];
}, true);

document.addEventListener(GM_EVT + "-x", (e) => {
  const d = (e as CustomEvent).detail;
  if (d === "on") { on = true; tell(false); }
  else if (d === "refresh" && on) void refresh();
});
// another tab, the app or a ROXTRA feature elsewhere may have changed the avatar: re-read when this tab comes back
document.addEventListener("visibilitychange", () => { if (on && truth && document.visibilityState === "visible") void refresh(); });
