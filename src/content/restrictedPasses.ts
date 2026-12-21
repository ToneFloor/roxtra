// Passes of private / moderated experiences (lazy module content/passes-ui.js, imported by buyhelpers.ts while games.restricted and
// games.restrictedPasses are on): a list on the "not accessible" game page, and a read-only pass card where /game-pass/<id> shows an error.
// Adapted from RoValra (GPL-3.0) src/content/features/games/gamePassViewer.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, injectStyle } from "../shared/dom";
import { rbx, thumb } from "../shared/api";
import { parsePassInfo, parsePasses, priceText } from "../shared/rovalraGames";

const CSS = `
.rx-pv{width:min(640px,calc(100% - 24px));margin:16px auto;text-align:left;color:var(--rx-text);font:14px/1.4 var(--rx-font)}
.rx-pv h2,.rx-pv h3{margin:0 0 8px;color:var(--rx-text-strong)}
.rx-pv-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:8px}
.rx-pv-card{display:flex;gap:10px;align-items:center;padding:8px;border-radius:var(--rx-r3);background:var(--rx-surface-2);color:inherit;text-decoration:none!important;min-width:0}
.rx-pv-pic{width:56px;height:56px;flex:none;border-radius:var(--rx-r2);background:var(--rx-surface-3);overflow:hidden}.rx-pv-pic img{width:100%;height:100%;object-fit:cover;display:block}
.rx-pv-tx{min-width:0}.rx-pv-tx b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong)}
.rx-pv-one{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}.rx-pv-one .rx-pv-pic{width:150px;height:150px}
.rx-pv-note{font-size:12px;color:var(--rx-text-muted);margin:8px 0 0}
`;
const pic = (iconId: number) => {
  const el = h("span", { class: "rx-pv-pic" });
  if (iconId) void thumb("assets", iconId).then((src) => { if (src) el.append(h("img", { src, alt: "" })); });
  return el;
};

/** The pass list of a universe, appended to `host`. Nothing is added when there are none or Roblox refuses. */
export async function listPasses(universeId: number, host: HTMLElement): Promise<void> {
  const r = await rbx<unknown>(`https://apis.roblox.com/game-passes/v1/universes/${universeId}/game-passes?pageSize=50&passView=Full`, { private: true, ttl: 300_000, retry429: false }).catch(() => null);
  const passes = parsePasses(r);
  if (!passes.length || host.querySelector("#rx-pv-list")) return;
  injectStyle("roxtra-passes", CSS);
  host.append(h("section", { class: "rx-pv", id: "rx-pv-list" }, h("h3", null, "Passes"),
    h("div", { class: "rx-pv-grid" }, ...passes.map((p) => h("a", { class: "rx-pv-card", href: `https://www.roblox.com/game-pass/${p.id}/-` },
      pic(p.iconId), h("span", { class: "rx-pv-tx" }, h("b", { title: p.name }, p.name), h("span", null, priceText(p.price))))))));
}

/** Roblox's error page on /game-pass/<id>: show what the pass's own public record says. */
export async function showPass(passId: number, host: HTMLElement): Promise<void> {
  const p = parsePassInfo(await rbx<unknown>(`https://apis.roblox.com/game-passes/v1/game-passes/${passId}/product-info`, { ttl: 300_000, retry429: false }).catch(() => null));
  if (!p || document.getElementById("rx-pv-one")) return;
  injectStyle("roxtra-passes", CSS);
  const c = p.creator;
  host.prepend(h("section", { class: "rx-pv", id: "rx-pv-one" }, h("h2", null, p.name), h("div", { class: "rx-pv-one" }, pic(p.iconId),
    h("div", null,
      c ? h("div", null, "By ", c.id ? h("a", { href: `https://www.roblox.com/${c.group ? "communities" : "users"}/${c.id}/${c.group ? "about" : "profile"}` }, c.name) : c.name) : null,
      h("div", null, `Price: ${priceText(p.price)}`),
      p.placeId ? h("div", null, h("a", { href: `https://www.roblox.com/games/${p.placeId}` }, "Open the experience")) : null,
      p.description ? h("p", null, p.description) : null)),
    h("p", { class: "rx-pv-note" }, "Roxtra: Roblox does not show this pass's page. This is its public record; nothing can be bought here.")));
}
