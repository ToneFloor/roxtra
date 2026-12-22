// The settings page inside Roblox's own, loaded when it is opened or searched. Without account actions and custom CSS: those are only on
// ROXTRA's own page, and the worker refuses them from here as well.
import { send } from "../../../core/messages";
import { iRight } from "../../../ui/icons";
import { openPage } from "../../foundation/public";
import { themes } from "../../look/public";
import { matches, norm, ROBLOX_WORDS, tokens } from "../search";
import * as friends from "../friends";
import { askRoblox } from "../previews/ask";
import { settingsStore } from "../store";
import { mountApp, type App } from "../view/app";
import CSS from "../view/app-css";
import { button, enter, h, mount, toast } from "../view/kit";
import { loadSettings } from "../view/parts";
import type { Site } from "./link";

const PANEL = `#shell{gap:clamp(24px,3.5cqw,56px);grid-template-columns:clamp(204px,17.2vw,245px) minmax(0,1fr)}
.rail{top:65px;height:auto;max-height:calc(100dvh - 78px);padding:0;background:none;box-shadow:none}
main{width:100%;padding:0 0 64px}.example-dock{top:72px!important}#nav-manage-settings{margin-top:18px}
@container rx (max-width:740px){.rail{padding:0;margin-bottom:16px}main{padding:0 0 48px}}`;

export async function mountPanel(view: HTMLElement, site: Site): Promise<App> {
  const host = h("div"), root = mount(host, { signal: site.signal, css: CSS + PANEL }), { box, signal } = root;
  try {
    const all = await loadSettings();
    const app = await mountApp({
      box, signal, inRoblox: true, all, friends, themes, ask: askRoblox({ signal }), search: site.search, start: "quick",
      store: settingsStore(all.map((o) => o.id), (q) => { void send(openPage, { page: "options", ...(q ? { q } : {}) }).catch(() => toast({ text: "Could not open the settings page. Use the ROXTRA icon in your browser's toolbar.", kind: "bad" })); }),
      went: () => site.chosen(),
      menu: (open) => site.topics(open),
      others: (q, ours) => results(q, ours),
    });
    function results(q: string, ours: number): number {
      const out = box.querySelector<HTMLElement>("#site-results")!, had = out.querySelector<HTMLElement>(":focus")?.dataset["route"];
      const found = !tokens(q).length ? [] : site.menu().flatMap(({ link, group }) => {
        const route = /^#!\/([\w-]+)$/.exec(link.getAttribute("href") ?? "")?.[1], name = link.textContent?.trim() ?? "";
        if (!route || !matches(` ${norm([name, group, route, ROBLOX_WORDS[route] ?? ""].join(" "))}`, q)) return [];
        // the menu may be another one by the time it is pressed
        const b = button({ label: name, kind: "quiet", wide: true, onPress: () => { const now = site.menu().find((m) => m.link.getAttribute("href") === `#!/${route}`); if (now) site.open(now.link); } }).el;
        b.dataset["route"] = route;
        return [b];
      });
      out.hidden = !found.length;
      out.replaceChildren(...(found.length ? [h("h2", null, "Roblox"), ...found, ...(ours ? [h("h2", null, "Roxtra")] : [])] : []));
      if (had) (found.find((b) => b.dataset["route"] === had) ?? { focus: site.search.focus }).focus({ preventScroll: true });
      return found.length;
    }
    if (site.search.get()) app.search();
    view.replaceChildren(host);
    void enter(box, { from: "fade" });
    return app;
  } catch (e) { root.destroy(); throw e; }
}
