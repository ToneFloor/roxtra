// Builds pictures of banned accounts: Roblox hides theirs, but its renderer still draws the avatar. One at a time per tab, kept for a day.
import type { Life } from "../../../core/net";
import { ApiError, read, sleep, whoIs } from "../../../core/net";
import { definitionKey, lookToV2, readAvatar, renderBody } from "../../avatar/public";
import { changeMine, readMine } from "../userStore";
import { clean, fresh, GAP, outcome, PICTURE, put, same, TRIES } from "./picture";

const KEY = "roxtra.reveal.img", known = new Map<number, { p: Promise<string | null>; failed: number }>();
const life: Life = { signal: new AbortController().signal }; // several features wait for the same picture: it does not end with one of them
let tail: Promise<unknown> = Promise.resolve(), pause = 0;
/** Roblox drops the file after a month, some earlier. */
const there = (src: string): Promise<boolean> => Promise.race([new Promise<boolean>((r) => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = src; }), sleep(life, 10_000).then(() => false)]); // the others wait behind it

/** The one made less than a day ago, if its file still loads: nobody is handed a dead address. */
async function ready(id: number): Promise<string | null> {
  const me = await whoIs(life), src = me ? fresh(clean(await readMine(me, KEY), Date.now()), id, Date.now()) : null;
  return src && await there(src) ? src : null;
}
async function build(id: number): Promise<string | null> {
  const me = await whoIs(life);
  if (!me) return null; // Roblox only draws for someone who is signed in
  const mine = clean(await readMine(me, KEY).catch(() => null), Date.now());
  if (Date.now() < pause) return null;
  const body = { ...renderBody(lookToV2(await read(life, `https://avatar.roblox.com/v2/avatar/users/${id}/avatar`, { maxAge: 300_000, parse: readAvatar }))), thumbnailConfig: PICTURE };
  const key = definitionKey(body), old = same(mine, id, key);
  const keep = (src: string) => { void changeMine(me, KEY, (now) => put(clean(now, Date.now()), id, key, src, Date.now())).catch(() => {}); return src; };
  if (old && await there(old)) return keep(old); // looked at: not again before tomorrow
  for (let i = 0; i < TRIES; i++) {
    if (i) await sleep(life, GAP);
    const o = await read(life, "https://avatar.roblox.com/v1/avatar/render", { body, fresh: true, retry: false, parse: outcome });
    if (o.kind === "done") return await there(keep(o.url)) ? o.url : null;
    if (o.kind === "fail") return null;
  }
  return null;
}
/** null: none for now. It is asked again after 90 s at the earliest. */
export function picture(id: number): Promise<string | null> {
  const have = known.get(id);
  if (have && (!have.failed || Date.now() - have.failed < 90_000)) return have.p;
  const make = () => tail = tail.then(() => build(id)).catch((e: unknown) => { if (e instanceof ApiError && e.status === 429) pause = Date.now() + Math.max(30, e.retryAfter ?? 60) * 1000; return null; });
  const p = ready(id).catch(() => null).then((u) => u ?? make()); // looked at outside the queue: a slow file holds nobody up
  const mine = { p, failed: 0 };
  known.set(id, mine);
  void p.then((u) => { if (!u) mine.failed = Date.now(); });
  return p;
}
/** The file behind this address does not load: it is not used again, and the next try builds a new one. */
export async function forget(id: number, src: string): Promise<void> {
  const have = known.get(id);
  if (await have?.p === src && known.get(id) === have) known.set(id, { p: Promise.resolve(null), failed: Date.now() });
  await changeMine(await whoIs(life), KEY, (now) => { const all = clean(now, Date.now()); return all[id]?.u === src ? Object.fromEntries(Object.entries(all).filter(([k]) => k !== String(id))) : now; });
}
