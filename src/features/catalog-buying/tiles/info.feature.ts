// The (i) button: what the game is, in a popover. One request on the press, shared with the rest of the page.
import { h, type Feature, type Start } from "../../../core";
import { date, players, short } from "../../../core/format";
import { experience, text } from "../../../core/lookups";
import { button, use } from "../../../ui";
import { openPopover, tooltip } from "../../../ui/float.shared";
import { iInfo } from "../../../ui/icons";
import { say } from "./launch";
import { serversUrl, TILE } from "./logic";
import { complete, gameOf, hold, tileBtn, tilePart } from "./overlay.shared";

const CSS = `.rx-ti{display:grid;gap:12px;width:280px;font:400 13px/1.45 var(--rx-font);color:var(--rx-text)}.rx-ti h3{margin:0;font:700 15px/1.3 var(--rx-font);color:var(--rx-text-strong);overflow-wrap:anywhere}.rx-ti p{margin:0}
.rx-ti .by{color:var(--rx-text-muted);font-size:12px}.rx-ti dl{display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px 12px;margin:0}.rx-ti dt{color:var(--rx-text-muted);font-size:11px}.rx-ti dd{margin:0;color:var(--rx-text-strong);font-weight:600;font-variant-numeric:tabular-nums}
.rx-ti .desc{display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-line;overflow-wrap:anywhere}.rx-ti .go{display:flex;gap:8px;flex-wrap:wrap}`;
const num = (v: unknown, say: (n: number) => string = short) => (typeof v === "number" ? say(v) : "?");

export const feature: Feature = { on: { all: ["discover.tileButtons", "discover.tileInfo"] }, pages: ["home", "charts", "communities", "profile", "inventory", "game"], when: { hover: TILE } };
export const start: Start = (ctx) => {
  use(CSS); // the popover is a kit float
  const el = tileBtn("info", "Game info", iInfo, async (_, card) => {
    if (el.hasAttribute("aria-busy")) return;
    const free = hold();
    el.setAttribute("aria-busy", "true");
    try {
      const g = await complete(ctx, gameOf(card)), d = g.universeId ? await experience(ctx, g.universeId).catch(() => null) : null;
      if (ctx.signal.aborted) return;
      if (!d) return say("Couldn't load this game's details.");
      const by = text((d["creator"] as { name?: unknown } | null)?.name), about = text(String(d["description"] ?? "").replace(/\n/g, "\u2028"), 1200)?.replace(/\u2028/g, "\n");
      const stat = (label: string, v: string) => h("div", {}, h("dt", {}, label), h("dd", {}, v)), day = (v: unknown) => (typeof v === "string" && date(v)) || "?";
      const pop = openPopover(el, { label: "Game info", body: h("div", { class: "rx-ti" },
        h("div", {}, h("h3", {}, text(d["name"]) ?? g.name), by && h("p", { class: "by" }, `By ${by}`)),
        h("dl", {}, stat("Playing", num(d["playing"], players)), stat("Visits", num(d["visits"])), stat("Favorites", num(d["favoritedCount"])), stat("Server size", num(d["maxPlayers"] || null)), stat("Created", day(d["created"])), stat("Updated", day(d["updated"]))),
        about && h("p", { class: "desc" }, about),
        g.placeId ? h("div", { class: "go" }, button({ label: "Open game page", kind: "primary", size: "s", href: `https://www.roblox.com/games/${g.placeId}/` }).el,
          ctx.get("discover.tileServers") && button({ label: "View servers", size: "s", href: serversUrl(g.placeId) }).el) : null) });
      el.removeAttribute("aria-busy");
      await pop.closed;
    } catch (e) { if (!ctx.signal.aborted) { say("Couldn't show this game's details."); throw e; } } finally { el.removeAttribute("aria-busy"); free(); }
  });
  tooltip(el, "Game info");
  tilePart(ctx, { row: "bottom", order: 1, el });
};
