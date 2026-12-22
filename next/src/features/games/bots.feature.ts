// "Some possible bots": many near-identical headshots in the fullest servers. Only a guess, and worded as one.
// Adapted from RoValra (GPL-3.0) content/features/games/about/botDetector.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { aHash, grayGrid, scoreBots, type BotScore } from "../profile/public";
import { addLine, creatorLine, gameOf, lineBox, noLines } from "./game.shared";
import { readBots, saveBots } from "./logic/botcache";
import { rec, rows, str } from "./logic/read";

export const feature: Feature = { on: "games.botDetector", pages: ["game"], when: "idle" };
const SERVERS = 50, HEADS = 5;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game || !await creatorLine(ctx)) return;
  ctx.undo(noLines); // the mark below may stand alone
  let s: BotScore | null = null;
  try { s = readBots(localStorage, game.placeId, Date.now()); } catch { /* blocked: check again */ }
  if (!s) {
    try { s = await scan(ctx, game.placeId); } catch (e) { if (!ctx.signal.aborted) lineBox()?.setAttribute("data-rx-bot", "error"); throw e; }
    try { saveBots(localStorage, game.placeId, s, Date.now()); } catch { /* full or blocked */ }
  }
  lineBox()?.setAttribute("data-rx-bot", `${s.level}:${s.sampled}:${Math.round(s.pct)}`);
  if (s.level !== "some" && s.level !== "lots") return;
  const pct = Math.round(s.pct);
  addLine(ctx, 30, h("span", { id: "rx-gx-bots", class: s.level === "lots" ? "rx-bad" : "rx-warn",
    title: `ROXTRA looked at ${s.sampled} players in the fullest servers and ${s.bots} (${pct}%) have an almost identical avatar headshot to another player in the same group. That is a common sign of bots or fake players, but it is only a guess.` },
    `${s.level === "lots" ? "Lots of" : "Some"} possible bots (${pct}%)`));
};

async function scan(ctx: Ctx, placeId: number): Promise<BotScore> {
  // one request; the server list allows about three a minute
  const tokens = await read(ctx, `https://games.roblox.com/v1/games/${placeId}/servers/Public?sortOrder=Desc&limit=100&excludeFullGames=false`, { retry: false, parse: (r) =>
    rows(r).slice(0, SERVERS).flatMap((s) => { const t = rec(s)?.playerTokens; return Array.isArray(t) ? t.map(str).filter(Boolean).slice(0, HEADS) : []; }) });
  if (scoreBots(tokens).level === "unknown") return { sampled: tokens.length, bots: 0, pct: 0, level: "unknown" }; // too few for a verdict: no pictures asked
  const urls: (string | null)[] = tokens.map(() => null);
  for (let at = 0; at < tokens.length; at += 100) {
    const body = tokens.slice(at, at + 100).map((token, k) => ({ requestId: String(at + k), token, type: "AvatarHeadshot", size: "48x48", format: "Png", isCircular: false }));
    const got = await read(ctx, "https://thumbnails.roblox.com/v1/batch", { private: true, retry: false, body, parse: (r) => rows(r).map(rec) }).catch(() => []);
    for (const d of got) { const i = Number(d?.requestId); if (i in urls && d?.state === "Completed") urls[i] = str(d.imageUrl) || null; }
  }
  const hashes: (string | null)[] = urls.map(() => null);
  let next = 0;
  await Promise.all(Array.from({ length: 12 }, async () => {
    while (next < urls.length && !ctx.signal.aborted) { const i = next++, url = urls[i], grid = url ? await grayGrid(url, 8, 8) : null; if (grid) hashes[i] = aHash(grid); }
  }));
  ctx.signal.throwIfAborted();
  return scoreBots(hashes);
}
