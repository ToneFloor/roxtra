// The settings page inside Roblox's own, loaded when it is opened or searched. It has every setting; view/row.ts asks for a press in plain sight
// where one changes the account.
import { send } from "../../../core/messages";
import { openPage } from "../../foundation/public";
import { themes } from "../../look/public";
import { matches, norm, ROBLOX_WORDS, tokens } from "../search";
import * as friends from "../friends";
import { settingsStore } from "../store";
import { mountApp, type App } from "../view/app";
import CSS, { KEYS } from "../view/app-css";
import { button, enter, h, mount, toast } from "../view/kit";
import { loadSettings } from "../view/parts";
import type { Site } from "./link";

// Beside Roblox's side of the switch: the columns, title and menu rows of account-css.ts, so only the content changes.
const PANEL = `${KEYS}#shell{gap:clamp(24px,2.4vw,44px);grid-template-columns:clamp(204px,17.2vw,245px) minmax(0,1fr)}
.rail{top:calc(var(--rx-top) + 25px);height:auto;max-height:calc(100dvh - var(--rx-top) - 38px);padding:0;background:none}
main{width:100%;padding:0 0 64px}main>header{padding:0 0 6px}h1{padding:5px 0;font-size:20px;line-height:28px;letter-spacing:0}.staged .stage{top:calc(var(--rx-top) + 24px)}
@container rx (max-width:900px){#shell{gap:24px;grid-template-columns:188px minmax(0,1fr)}}
@container rx (max-width:740px){.rail{padding:0;margin-bottom:16px}main{padding:0 0 48px}}`;

export async function mountPanel(view: HTMLElement, site: Site): Promise<App> {
  const host = h("div"), root = mount(host, { signal: site.signal, css: CSS.replace("max-width:850px", "max-width:740px") + PANEL }), { box, signal } = root;
  try {
    const all = await loadSettings();
    const app = await mountApp({
      box, signal, inRoblox: true, all, friends, themes, search: site.search, start: "start",
      store: settingsStore(all.map((o) => o.id)),
      open: (page) => { void send(openPage, { page }).catch(() => toast({ text: "Couldn't open that page. Try again in a moment.", kind: "bad" })); },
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
      out.replaceChildren(...(found.length ? [h("h2", null, "Roblox"), ...found, ...(ours ? [h("h2", null, "ROXTRA")] : [])] : []));
      if (had) (found.find((b) => b.dataset["route"] === had) ?? { focus: site.search.focus }).focus({ preventScroll: true });
      return found.length;
    }
    if (site.search.get()) app.search();
    view.replaceChildren(host);
    void enter(box, { from: "fade" });
    return app;
  } catch (e) { root.destroy(); throw e; }
}
