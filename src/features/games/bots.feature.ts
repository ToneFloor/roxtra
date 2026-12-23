// "Some possible bots (12%)": many players in the fullest servers with almost the same headshot. A guess, and always worded as one.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { isDrawing } from "../../core/again";
import { read } from "../../core/net";
import { aHash, grayGrid, scoreBots, type BotScore } from "../profile/public";
import { addLine, creatorLine, gameOf, lineBox, noLines } from "./game.shared";
import { readBots, saveBots } from "./logic/botcache";
import { rec, rows, str } from "./logic/read";

export const feature: Feature = { on: "games.botDetector", pages: ["game"], when: "idle" };

const HEADS = 200, EACH = 10; // two picture requests' worth, from 20 servers or more: one odd server can't decide it
const BATCH = 100, AT_ONCE = 8; // Roblox's limit for one request; and few enough that the page's own pictures don't wait
const LEVELS = { some: ["Some possible bots", "rx-warn"], lots: ["Lots of possible bots", "rx-bad"] } as const;

export const start: Start = async (ctx) => {
  const game = await gameOf(ctx);
  if (!game || !(await creatorLine(ctx))) return;
  const box = lineBox(), mark = (text: string) => box?.setAttribute("data-rx-bot", text);
  ctx.undo(() => { box?.removeAttribute("data-rx-bot"); noLines(); });
  let score: BotScore | null = null;
  try { score = readBots(localStorage, game.placeId, Date.now()); } catch { /* storage blocked: check */ }
  if (!score) {
    try { score = await check(ctx, game.placeId); } catch (e) { if (!ctx.signal.aborted) mark("error"); throw e; }
    if (ctx.signal.aborted) return; // stopped half way: not a result
    try { saveBots(localStorage, game.placeId, score, Date.now()); } catch { /* blocked or full: check again next time */ }
  }
  const pct = Math.round(score.pct);
  mark(`${score.level}:${score.sampled}:${pct}`);
  if (score.level !== "some" && score.level !== "lots") return;
  const [text, look] = LEVELS[score.level];
  addLine(ctx, 30, h("p", { id: "rx-gx-bots", class: look, title: `We looked at ${score.sampled} players in the fullest servers. ${score.bots} of them (${pct}%) have almost the same headshot as another player in the same group. That is a common sign of bots or fake players, but it is only a guess.` }, `${text} (${pct}%)`));
};

async function check(ctx: Ctx, placeId: number): Promise<BotScore> {
  // server after server: the comparison looks at neighbours
  const tokens = await read(ctx, `https://games.roblox.com/v1/games/${placeId}/servers/Public?sortOrder=Desc&limit=100&excludeFullGames=false`, { private: true, retry: false,
    parse: (r) => rows(r).flatMap((s) => { const list = rec(s)?.playerTokens; return Array.isArray(list) ? list.map(str).filter(Boolean).slice(0, EACH) : []; }).slice(0, HEADS) });
  const few = scoreBots(tokens);
  if (few.level === "unknown") return few; // too few for a verdict: no picture is needed to know that

  const urls = new Map<number, string>();
  let lost: unknown = null;
  await Promise.all(Array.from({ length: Math.ceil(tokens.length / BATCH) }, async (_, n) => {
    const from = n * BATCH, body = tokens.slice(from, from + BATCH).map((token, i) => ({ requestId: String(from + i), token, type: "AvatarHeadshot", size: "48x48", format: "Png", isCircular: false }));
    const list = await read(ctx, "https://thumbnails.roblox.com/v1/batch", { body, maxAge: 0, retry: false, parse: (r) => rows(r) }).catch((e: unknown) => { lost = e; return []; });
    for (const raw of list) { const p = rec(raw), at = Number(p?.requestId), url = str(p?.imageUrl); if (p?.state === "Completed" && url && Number.isInteger(at)) urls.set(at, url); else if (isDrawing(p?.state)) lost ??= new Error("Roblox is still drawing a headshot"); }
  }));
  const hashes: (string | null)[] = tokens.map(() => null), todo = [...urls];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let next = todo.shift(); next && !ctx.signal.aborted; next = todo.shift()) { const gray = await grayGrid(next[1], 8, 8); if (gray) hashes[next[0]] = aHash(gray); else lost ??= new Error("Couldn't read a headshot"); }
  }));
  const score = scoreBots(hashes);
  if (lost && score.level === "unknown") throw lost; // too few because answers got lost or pictures are still being drawn: not a result, never stored. The core starts this again later
  return score;
}
