// "Played 1.6 h this week" under the game's title. Roblox's own 7-day figure first; when it has none, what this computer recorded.
// Neither: nothing is shown. Only for the account that is signed in.
import { h, type Feature, type Start } from "../../../core";
import { read, viewer } from "../../../core/net";
import { send } from "../../../core/messages";
import { mask, mount, real } from "../../../ui";
import { PLAYTIME_SPOT } from "../../games/public";
import { openPlaytime } from "./messages";
import { dayKey, formatDuration, formatHours, totalInWindow, universeForPlace, WEEKLY_SCREENTIME_URL, weeklyMinutesFor } from "./model";
import { readGames, readPlaytime } from "./store";

export const feature: Feature = { on: "playtime.chip", pages: ["game"], when: "idle" };
const CSS = `button{display:inline-flex;align-items:center;gap:6px;height:32px;margin:0 -8px;padding:0 8px;border:0;border-radius:var(--rx-r2);background:none;color:var(--rx-text-muted);font-size:12px;cursor:pointer;transition:color var(--rx-dur-1) var(--rx-ease)}
button:hover{color:var(--rx-text-strong)}i{width:6px;height:6px;border-radius:50%;background:var(--rx-emph)}`;

export const start: Start = async (ctx) => {
  const uid = viewer(), place = ctx.page.id;
  if (!uid || !place) return;
  const universe = universeForPlace(await readGames(uid).catch(() => ({})), place) ?? (await ctx.find("#game-detail-meta-data"))?.getAttribute("data-universe-id") ?? null;
  if (!universe) return;
  const weekly = await read(ctx, WEEKLY_SCREENTIME_URL, { private: true, maxAge: 600_000, retry: false, parse: (v) => weeklyMinutesFor(v, universe) }).catch(() => null);
  if (ctx.signal.aborted) return;
  // 14 months of days: only read when they are needed, for the chip itself or for its tooltip
  let kept: Promise<{ total: number; week: number; month: number } | null> | null = null;
  const local = () => kept ??= (async () => {
    const today = dayKey(Date.now()), { days } = await readPlaytime(uid, today), sum = (n: number) => totalInWindow(days, today, n, universe), total = sum(400);
    return total > 0 ? { total, week: sum(7), month: sum(30) } : null;
  })().catch(() => null);
  const mine = weekly === null ? await local() : null;
  if (ctx.signal.aborted || weekly === null && !mine) return;

  const host = h("span", { id: "rx-playtime-chip", "data-source": weekly !== null ? "roblox" : "tracker" }), root = mount(host, { signal: ctx.signal, css: CSS });
  const chip = h("button", { type: "button" }, h("i"), weekly !== null ? `Played ${formatHours(weekly)} this week` : `Played ${formatHours(mine!.total)}`);
  ctx.on(chip, "click", (e) => { if (real(e)) void send(openPlaytime).catch(() => {}); });
  let more = weekly !== null ? "Roblox's own count for the last 7 days." : "";
  chip.title = `${more} Opens your Playtime page.`.trim(); // the kit's tooltip would cost every game page 10 KB
  const words = (t: { total: number; week: number; month: number } | null) => { if (t) more = `${more} On this computer: ${formatDuration(t.week)} in 7 days, ${formatDuration(t.month)} in 30 days, ${formatDuration(t.total)} in all.`.trim(); chip.title = `${more} Opens your Playtime page.`; };
  if (mine) words(mine); else { let asked = false; const ask = () => { if (!asked) { asked = true; void local().then(words); } }; ctx.on(chip, "pointerenter", ask); ctx.on(chip, "focus", ask); }
  root.box.append(mask(chip, "roxtra"));

  // in the overview strip while that is on, else under the title
  let gone: (() => Promise<void>) | null = null;
  const put = () => { void gone?.(); gone = ctx.place(host, ctx.get("games.overview") ? { at: PLAYTIME_SPOT, where: "last" } : { at: ".game-title-container .game-title-row, .game-title-container", where: "last" }); };
  put(); ctx.watch(["games.overview"], put);
};
