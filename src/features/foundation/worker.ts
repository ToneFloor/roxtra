// Foundation's part of the worker: settings saved from roblox.com, "open a ROXTRA page", and the right-click copy menu.
import { answer, toPage, type WorkerModule } from "../../core/worker";
import { linkTarget } from "../../core/links";
import { mayAsk } from "../../core/messages";
import { reset, save } from "../../core/settings/save";
import { check, migrateSettings, resetSettings, saveSettings, siteIds } from "../../core/settings/write";
import { copy, openPage } from "./public";

const SITE = "https://www.roblox.com/", GAMES = [`${SITE}games/*`, `${SITE}*/games/*`];
const PLACES = ["games", "catalog", "bundles", "users", "groups", "communities", "badges", "game-pass", "library"].flatMap((p) => [`${SITE}${p}/*`, `${SITE}*/${p}/*`]);
const link = (id: string, title: string, targetUrlPatterns: string[]) => ({ id, title, contexts: ["link"] as ["link"], targetUrlPatterns, documentUrlPatterns: [SITE + "*"] });
const page = (id: string, title: string, documentUrlPatterns: string[]) => ({ id, title, contexts: ["page"] as ["page"], documentUrlPatterns });
const options = (path: string) => chrome.tabs.create({ url: chrome.runtime.getURL(`options/${path}`) });

export const worker: WorkerModule = {
  on: [
    answer(save, (o, sender) => { check(o, mayAsk("roblox", sender)); return saveSettings(o.patch, o.expected); }),
    answer(reset, ({ ids }, sender) => {
      const site = mayAsk("roblox", sender) ? siteIds() : null;
      return resetSettings(site ? ids?.filter((id) => site.includes(id)) ?? site : ids);
    }),
    answer(openPage, async (o) => {
      if (o.page === "playtime") await options("playtime.html");
      else if (o.q) await options("options.html?q=" + encodeURIComponent(o.q));
      else await chrome.runtime.openOptionsPage();
    }),
  ],
  async started(reason) {
    // in a test build it opens behind the page under test: a covered tab draws no frames
    if (reason === "install") void (__RX_TEST__ ? chrome.tabs.create({ url: chrome.runtime.getURL("options/options.html"), active: false }) : chrome.runtime.openOptionsPage());
    await migrateSettings();
  },
  menus: {
    on: "ui.contextMenu",
    items: [link("rx-copy-id", "Copy ID", PLACES), link("rx-copy-link", "Copy clean link", PLACES), page("rx-copy-page-id", "Copy this page's ID", PLACES),
      link("rx-copy-universe", "Copy universe ID", GAMES), page("rx-copy-page-universe", "Copy universe ID", GAMES)],
    click(info, tab) {
      const from = info.frameId || info.frameUrl ? info.frameUrl : info.pageUrl, menu = String(info.menuItemId);
      if (tab?.id === undefined || !info.pageUrl?.startsWith(SITE) || !from?.startsWith(SITE)) return;
      const t = linkTarget(menu.includes("-page-") ? from : info.linkUrl);
      if (!t || (menu.endsWith("-universe") && t.kind !== "game")) return;
      void toPage(tab.id, copy, menu.endsWith("-universe") ? { universeOf: t.id } : menu === "rx-copy-link" ? { text: t.url, what: "Link" } : { text: String(t.id), what: "ID" }).catch(() => {});
    },
  },
};
