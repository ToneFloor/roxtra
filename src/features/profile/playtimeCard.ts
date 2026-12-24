// "Your playtime" at the end of your own profile: half a year of days, and what you played most this month. From this computer only.
import { h, type Ctx } from "../../core";
import { date } from "../../core/format";
import { experience, thumb } from "../../core/lookups";
import { send } from "../../core/messages";
import { readKeys } from "../../core/store";
import { button, enter, mask, mount, oops, tip } from "../../ui";
import { buildGrid, dayKey, dayTotals, formatDuration, mergeMonths, openPlaytime, playtimeKeys, topGames, totalInWindow } from "../servers/public";
import { CONTENT } from "./page.shared";
import { id, text } from "./parse.shared";
import { picture } from "./row.shared";

const WEEKS = 26; // the setting says "last half year"
const GAMES = 5, GAME_DAYS = 30;
const CSS = `
.p-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;margin-bottom:12px}.p-head :is(h2,p){margin:0}.p-head p{color:var(--rx-text-muted)}.p-head>.k-btn{margin-right:-10px}
.p-body{display:flex;flex-wrap:wrap;align-items:flex-start;gap:16px 32px}
.p-days{display:grid;grid-auto-flow:column;grid-template-rows:repeat(7,12px);grid-auto-columns:12px;gap:3px;flex:none;justify-content:end;max-width:100%;overflow:hidden}
.p-days i{border-radius:3px;background:var(--rx-hover)}.p-days i[data-l=none]{visibility:hidden}
${[30, 50, 75, 100].map((part, i) => `.p-days i[data-l="${i + 1}"]{background:color-mix(in srgb,var(--rx-accent) ${part}%,var(--rx-surface-2))}`).join("")}
.p-games{flex:1 1 260px;min-width:0;display:grid;gap:4px;margin:0;padding:0;list-style:none}
.p-games li{display:flex;align-items:center;gap:12px;color:var(--rx-text-muted)}.p-games li>span{flex:none;width:24px;height:24px;border-radius:var(--rx-r1);overflow:hidden;background:var(--rx-surface-2)}
.p-games img{display:block;width:100%;height:100%}.p-games img:not([src]){visibility:hidden}.p-games a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong);text-decoration:none}.p-games a[href]:hover{text-decoration:underline}`;

export async function playtimeCard(ctx: Ctx, me: number): Promise<void> {
  const today = dayKey(Date.now()), days = mergeMonths(await readKeys(playtimeKeys(today, me)), me), totals = dayTotals(days);
  if (!Object.keys(totals).length || ctx.signal.aborted) return;

  // the shade of a day is judged over the whole year, as on the Playtime page; only the end of it is drawn
  const cells = buildGrid(today, totals).cols.slice(-WEEKS).flat();
  const calendar = h("div", { class: "p-days", role: "img", "aria-label": `Playtime per day, last ${WEEKS} weeks` }, cells.map((c) => c
    ? tip(h("i", { "data-l": c.level }), "roxtra", `${date(new Date(`${c.day}T12:00`))}: ${c.minutes ? formatDuration(c.minutes) : "no play"}`)
    : h("i", { "data-l": "none" })));
  // time Roblox gave no game for has no real id
  const games = topGames(days, today, GAME_DAYS, Infinity).flatMap(({ u, minutes }) => { const n = id(u); return n ? [{ n, minutes, face: h("span"), name: h("a", null, "Game") }] : []; }).slice(0, GAMES);

  const host = h("section", { id: "rx-playtime", "aria-label": "Your playtime", style: { order: "8" } });
  mask(host, "roxtra");
  mount(host, { signal: ctx.signal, css: CSS }).box.append(
    h("div", { class: "p-head" }, h("div", null, h("h2", null, "Your playtime"), h("p", null, `${formatDuration(totalInWindow(days, today, 7))} in 7 days, ${formatDuration(totalInWindow(days, today, 30))} in 30 days. Only you see this.`)),
      button({ label: "Open Playtime", kind: "quiet", size: "s", onPress: () => void send(openPlaytime).catch(oops) }).el),
    h("div", { class: "p-body" }, calendar, games.length > 0 && h("ul", { class: "p-games", "aria-label": `Most played, last ${GAME_DAYS} days` }, games.map((g) => h("li", null, g.face, g.name, formatDuration(g.minutes))))));
  ctx.place(host, { at: CONTENT, where: "last" });
  void enter(host);
  ctx.near(host, () => {
    for (const g of games) {
      g.face.append(picture(thumb(ctx, "games/icons", g.n)));
      void ctx.again(async () => {
        const row = await experience(ctx, g.n), place = id(row?.["rootPlaceId"]);
        g.name.textContent = text(row?.["name"], 100) || "Game";
        if (place) g.name.href = `https://www.roblox.com/games/${place}/-`;
      });
    }
  });
}
