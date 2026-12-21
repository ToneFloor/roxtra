// Builds pictures of banned accounts: Roblox hides theirs, but its renderer still draws the avatar. One at a time per tab, kept for a day.
import type { Feature, Start } from "../../../core";
import { ApiError, read, viewer } from "../../../core/net";
import { definitionKey, lookToV2, readAvatar, renderBody } from "../../avatar/public.shared";
import { lateMark } from "../late.shared";
import { changeMine, readMine } from "../userStore";
import { clean, fresh, GAP, outcome, PICTURE, put, same, TRIES } from "./picture";
import { onPicture } from "./picture.shared";

export const feature: Feature = { on: "friends.revealBanned", pages: "*", when: { near: lateMark("picture") } };
const KEY = "roxtra.reveal.img";

export const start: Start = (ctx) => {
  const known = new Map<number, Promise<string | null>>();
  let tail: Promise<unknown> = Promise.resolve(), pause = 0;
  const wait = (ms: number) => new Promise<void>((go) => { ctx.after(ms, go); });

  async function build(id: number): Promise<string | null> {
    const me = await viewer();
    if (!me) return null; // Roblox only draws for someone who is signed in
    const mine = clean(await readMine(me, KEY).catch(() => null), Date.now()), kept = fresh(mine, id, Date.now());
    if (kept || Date.now() < pause) return kept;
    const body = { ...renderBody(lookToV2(await read(ctx, `https://avatar.roblox.com/v2/avatar/users/${id}/avatar`, { ttl: 300_000, parse: readAvatar }))), thumbnailConfig: PICTURE };
    const key = definitionKey(body), keep = (url: string) => { void changeMine(me, KEY, (now) => put(clean(now, Date.now()), id, key, url, Date.now())).catch(() => {}); return url; };
    const old = same(mine, id, key);
    if (old) return keep(old);
    for (let i = 0; i < TRIES && !ctx.signal.aborted; i++) {
      if (i) await wait(GAP);
      const o = await read(ctx, "https://avatar.roblox.com/v1/avatar/render", { body, fresh: true, retry: false, parse: outcome });
      if (o.kind === "done") return keep(o.url);
      if (o.kind === "fail") return null;
    }
    return null;
  }
  const picture = (id: number): Promise<string | null> => {
    const have = known.get(id);
    if (have) return have;
    const p = tail.then(() => build(id)).catch((e: unknown) => { if (e instanceof ApiError && e.status === 429) pause = Date.now() + Math.max(30, e.retryAfter || 60) * 1000; return null; });
    tail = p; known.set(id, p);
    void p.then((u) => { if (!u) ctx.after(90_000, () => known.delete(id)); }); // it may work later
    return p;
  };
  ctx.undo(onPicture(({ id, done }) => { void picture(id).then(done); }));
};
