// The last half year and the most played games, from the minutes kept on this computer. Nothing is drawn when nothing was kept. Asked at Roblox: names and
// icons of the five games, once the card is almost on screen. The full view is the Playtime page.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/playtime.js, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Ctx } from "../../core";
import { date } from "../../core/format";
import { experience, thumb } from "../../core/lookups";
import { send } from "../../core/messages";
import { readKeys } from "../../core/store";
import { button, enter, mask, mount } from "../../ui";
import { addDays, dayKey, dayTotals, formatDuration, mergeMonths, openPlaytime, playtimeKeys, topGames, totalInWindow } from "../servers/public";
import { CONTENT } from "./page.shared";
import { id, text } from "./parse.shared";
import { picture } from "./row.shared";

const WEEKS = 26;
const CSS = `.p{display:grid;gap:16px;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}.p-head{display:flex;align-items:center;justify-content:space-between;gap:16px}.p-head p{margin:0}
.p-in{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:32px;align-items:center}@container rx (max-width:640px){.p-in{grid-template-columns:minmax(0,1fr)}}
.p-days{display:grid;grid-template:repeat(7,auto)/repeat(${WEEKS},minmax(0,1fr));grid-auto-flow:column;gap:3px}.p-days>i{aspect-ratio:1;border-radius:3px;background:color-mix(in srgb,var(--rx-emph) var(--l,0%),var(--rx-surface-3))}.p-days>i.e{visibility:hidden}
.p-games{display:grid;gap:4px;margin:0;padding:0;list-style:none}.p-games a{display:flex;align-items:center;gap:12px;height:40px;color:var(--rx-text-strong);text-decoration:none}.p-games a[href]:hover b{text-decoration:underline}.p-games i{flex:none;width:32px;height:32px;border-radius:var(--rx-r1);background:var(--rx-surface-3);overflow:hidden}
.p-games img{display:block;width:100%;height:100%}.p-games img:not([src]){display:none}.p-games b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}`;

export async function playtimeCard(ctx: Ctx, me: number): Promise<void> {
  const today = dayKey(Date.now()), days = mergeMonths(await readKeys(playtimeKeys(today, me)), me), totals = dayTotals(days);
  if (!Object.keys(totals).length || !await ctx.find(CONTENT)) return;
  const host = h("section", { id: "rx-playtime", "aria-label": "Your playtime", style: "margin:24px 0;order:8" }), root = mount(host, { signal: ctx.signal, css: CSS });
  const first = addDays(today, -new Date(`${today}T12:00:00`).getDay() - (WEEKS - 1) * 7), most = Math.max(...Object.entries(totals).map(([d, m]) => d >= first ? m : 0)); // weeks start on Sunday, as on the Playtime page
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const day = addDays(first, i), min = totals[day] ?? 0;
    // the root keeps one marathon day from making every other day pale
    return day > today ? h("i", { class: "e" }) : h("i", { title: `${date(`${day}T12:00:00`)}: ${min ? formatDuration(min) : "nothing"}`, style: min ? `--l:${[25, 50, 75, 100][Math.ceil(4 * Math.sqrt(min / most)) - 1]}%` : "" });
  });
  const games = topGames(days, today, 30, 8).filter((g) => Number(g.u) > 0).slice(0, 5).map((g) => { const pic = h("i"), name = h("b", null, "Experience"), link = h("a", null, pic, name, h("span", { class: "num" }, formatDuration(g.minutes))); return { u: Number(g.u), pic, name, link }; });
  root.box.append(mask(h("div", { class: "p" },
    h("div", { class: "p-head" }, h("div", null, h("h2", null, "Your playtime"), h("p", { class: "muted small" }, `${formatDuration(totalInWindow(days, today, 7))} in 7 days, ${formatDuration(totalInWindow(days, today, 30))} in 30 days. Only you see this.`)),
      button({ label: "Open Playtime", kind: "quiet", size: "s", onPress: () => void send(openPlaytime).catch(() => {}) }).el),
    h("div", { class: "p-in" }, h("div", { class: "p-days", role: "img", "aria-label": `Playtime per day, last ${WEEKS} weeks` }, cells), games.length > 0 && h("ul", { class: "p-games", "aria-label": "Most played, last 30 days" }, games.map((g) => h("li", null, g.link))))), "roxtra"));
  ctx.place(host, { at: CONTENT, where: "last" });
  void enter(host);
  ctx.near(host, () => { for (const g of games) {
    g.pic.append(picture(thumb(ctx, "games/icons", g.u)));
    experience(ctx, g.u).then((x) => { const place = id(x?.["rootPlaceId"]); if (x) g.name.textContent = text(x["name"], 100) || "Experience"; if (place) g.link.href = `https://www.roblox.com/games/${place}/-`; }, () => {});
  } });
}
