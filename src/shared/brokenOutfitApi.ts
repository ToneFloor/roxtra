// Network + cache side of "outfits with deleted items" (logic in brokenOutfit.ts). Read-only: nothing here changes the account.
//  - states(kind, ids): thumbnail states, batched (ids asked within 40 ms share one GET of <= 100 ids), cached for the page.
//  - inspectOutfit(id): the outfit (v3 details, cached 10 min tab-wide by rbx) + which of its items are unavailable.
//  - repairPicture(id, look, drop): a 2D picture of the outfit without those items. Cached per account for a day (storage.local, userScope)
//    and per tab (sessionStorage), keyed by outfit id + hash of the render definition; otherwise POST avatar.roblox.com/v1/avatar/render,
//    polled while Pending (shared/avatarRender.ts). Renders share the tab-wide render queue and rate-limit cool-down with revealApi.ts (never two in flight).
import { rbx } from "./api";
import { failWhy, renderAvatar } from "./avatarRender";
import { shared } from "./shared";
import { viewerId } from "./session";
import { readMine, writeMine } from "./userData";
import { lookFromOutfit, outfitDetailsUrl, outfitNameOf, type Look, type WAsset } from "./avatareditor";
import { avatarKey, cleanImgStore, imageOk, putImage, sameDefinition, type ImgStore } from "./reveal";
import { DELETED_NAME, idBatches, parseStates, repairBody, unavailableAssets } from "./brokenOutfit";

type Kind = "users/outfits" | "assets";
const PARAM: Record<Kind, string> = { "users/outfits": "userOutfitIds", assets: "assetIds" };
const known = new Map<string, Promise<string | undefined>>();
const queue = new Map<Kind, Map<number, (s: string | undefined) => void>>();

async function flush(kind: Kind, q: Map<number, (s: string | undefined) => void>) {
  for (const ids of idBatches(q.keys())) {
    const got = await rbx<unknown>(`https://thumbnails.roblox.com/v1/${kind}?${PARAM[kind]}=${ids.join(",")}&size=150x150&format=Webp`, { ttl: 0 })
      .then(parseStates).catch(() => new Map<number, string>());
    for (const id of ids) q.get(id)!(got.get(id));
  }
}
/** Thumbnail state per id ("Completed", "Blocked", "Pending", ...; undefined when unknown). Pending/failed answers are asked again next time. */
export function states(kind: Kind, ids: number[]): Promise<Map<number, string | undefined>> {
  return Promise.all(ids.map((id) => {
    const k = `${kind}:${id}`;
    let p = known.get(k);
    if (!p) {
      let q = queue.get(kind);
      if (!q) { const b = q = new Map(); queue.set(kind, b); setTimeout(() => { queue.delete(kind); void flush(kind, b); }, 40); }
      const qq = q;
      p = new Promise<string | undefined>((r) => qq.set(id, r));
      known.set(k, p);
      void p.then((s) => { if (s !== "Completed" && s !== "Blocked" && s !== "Error") known.delete(k); });
    }
    return p.then((s) => [id, s] as const);
  })).then((rows) => new Map(rows));
}

export type Inspection = { id: number; name: string; look: Look; bad: WAsset[] };
/** READ ONLY. The outfit and its unavailable items (none = healthy). Throws when the details cannot be read. */
export async function inspectOutfit(id: number): Promise<Inspection> {
  const raw = await rbx<unknown>(outfitDetailsUrl(id), { ttl: 600_000, retry429: false });
  const look = lookFromOutfit(raw);
  return { id, name: outfitNameOf(raw) ?? `Outfit ${id}`, look, bad: await unavailableIn(look.assets) };
}
/** Which of these items are deleted or moderated (one batched thumbnails GET per 100 items). */
export async function unavailableIn(assets: WAsset[]): Promise<WAsset[]> {
  const st = await states("assets", assets.map((a) => a.id));
  // a failed (e.g. 429) or still-Pending answer is not "healthy": throw so the caller looks again later (live 2026-12-19: a 429 here
  // used to mark Blocked outfits as "blocked for another reason" for the rest of the visit)
  if (assets.some((a) => !DELETED_NAME.test(a.name.trim()) && (st.get(a.id) === undefined || st.get(a.id) === "Pending"))) throw new Error("asset states unknown");
  return unavailableAssets(assets, new Map([...st].filter((e): e is [number, string] => typeof e[1] === "string")));
}

// ── picture cache + render ───────────────────────────────────────────────────
const BASE = "roxtra.outfitRepair.img", SESSION = "rx.outfitRepair.img";
const CHAIN = "rx.reveal.chain", COOL = "rx.reveal.cool"; // same queue / cool-down as the banned-avatar pictures
function readSession(now: number): ImgStore { try { return cleanImgStore(JSON.parse(sessionStorage.getItem(SESSION) ?? "null"), now); } catch { return {}; } }
function writeSession(s: ImgStore) { try { sessionStorage.setItem(SESSION, JSON.stringify(s)); } catch { /* storage blocked */ } }
const readLocal = async (now: number): Promise<ImgStore> => cleanImgStore(await readMine(BASE).catch(() => undefined), now);
async function remember(id: number, key: string, url: string) {
  const now = Date.now();
  writeSession(putImage(readSession(now), id, key, url, now));
  await writeMine(BASE, putImage(await readLocal(now), id, key, url, now)).catch(() => false);
}
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const F = shared().facts;
  const run = ((F.get(CHAIN) as Promise<unknown> | undefined) ?? Promise.resolve()).then(job);
  F.set(CHAIN, run.catch(() => {}));
  return run;
}
/** Why the last picture of an outfit failed (shown on the card as data-rx-ob-err, for a live check). */
export const repairWhy = new Map<number, string>();
async function render(id: number, look: Look, drop: WAsset[]): Promise<string | null> {
  const body = repairBody(look, drop), key = avatarKey(body), now = Date.now();
  // the same definition rendered before (any age up to 30 days): no request at all
  const hit = sameDefinition(readSession(now), id, key) ?? sameDefinition(await readLocal(now), id, key);
  if (hit) { writeSession(putImage(readSession(now), id, key, hit, now)); return hit; }
  if (!(await viewerId())) { repairWhy.set(id, "login"); return null; } // Roblox renders only for a signed-in viewer
  if (Number(await (shared().facts.get(COOL) ?? 0)) > Date.now()) { repairWhy.set(id, "cooldown"); return null; }
  return enqueue(async () => {
    const r = await renderAvatar(body); // shared with the 3D viewer: meta cleaned, 400 retried without meta, ~25 s of polling
    if ("url" in r) {
      if (!imageOk(r.url)) { repairWhy.set(id, "bad url"); return null; }
      repairWhy.delete(id);
      await remember(id, key, r.url);
      return r.url;
    }
    if (r.fail === "rate") shared().facts.set(COOL, Promise.resolve(Date.now() + Math.max(30, r.retryAfter || 60) * 1000));
    repairWhy.set(id, failWhy(r));
    return null;
  });
}
const pics = new Map<number, Promise<string | null>>();
/** The outfit's picture without its unavailable items, or null (logged out, rate limited, render failed). Once per outfit per page; never rejects. */
export function repairPicture(id: number, look: Look, drop: WAsset[]): Promise<string | null> {
  let p = pics.get(id);
  if (!p) { p = render(id, look, drop).catch(() => null); pics.set(id, p); void p.then((u) => { if (!u) setTimeout(() => pics.delete(id), 90_000); }); }
  return p;
}
