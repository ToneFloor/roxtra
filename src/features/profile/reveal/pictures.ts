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

async function build(id: number): Promise<string | null> {
  const me = await whoIs(life);
  if (!me) return null; // Roblox only draws for someone who is signed in
  const mine = clean(await readMine(me, KEY).catch(() => null), Date.now()), kept = fresh(mine, id, Date.now());
  if (kept || Date.now() < pause) return kept;
  const body = { ...renderBody(lookToV2(await read(life, `https://avatar.roblox.com/v2/avatar/users/${id}/avatar`, { maxAge: 300_000, parse: readAvatar }))), thumbnailConfig: PICTURE };
  const key = definitionKey(body), old = same(mine, id, key);
  const keep = (src: string) => { void changeMine(me, KEY, (now) => put(clean(now, Date.now()), id, key, src, Date.now())).catch(() => {}); return src; };
  if (old && await there(old)) return keep(old); // looked at: not again before tomorrow
  for (let i = 0; i < TRIES; i++) {
    if (i) await sleep(life, GAP);
    const o = await read(life, "https://avatar.roblox.com/v1/avatar/render", { body, fresh: true, retry: false, parse: outcome });
    if (o.kind === "done") return keep(o.url);
    if (o.kind === "fail") return null;
  }
  return null;
}
/** null: none for now. It is asked again after 90 s at the earliest. */
export function picture(id: number): Promise<string | null> {
  const have = known.get(id);
  if (have && (!have.failed || Date.now() - have.failed < 90_000)) return have.p;
  const p = tail.then(() => build(id)).catch((e: unknown) => { if (e instanceof ApiError && e.status === 429) pause = Date.now() + Math.max(30, e.retryAfter ?? 60) * 1000; return null; });
  const mine = { p, failed: 0 };
  tail = p; known.set(id, mine);
  void p.then((u) => { if (!u) mine.failed = Date.now(); });
  return p;
}
