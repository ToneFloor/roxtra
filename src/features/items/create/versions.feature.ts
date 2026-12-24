// A Download button on every row of a place's version history.
import { h, type Feature, type Start } from "../../../core";
import { text } from "../../../core/lookups";
import { button, mount } from "../../../ui";
import { toast } from "../../../ui/toast.shared";
import { asker } from "../ask";
import { economyOf } from "../data";
import { act, fromOf, iSave } from "../files/buttons";
import { savePlace } from "../files/fetch.shared";
import { historyPlace, versionOf } from "./parse";

const ROW = 'tr[data-testid^="version-history-"]';
export const feature: Feature = { on: { all: ["item.assetTools", "item.versions", "item.placeVersions"] }, pages: ["create"], when: { appears: ROW } };
export const start: Start = (ctx) => {
  ctx.each<HTMLTableRowElement>(ROW, (row) => {
    const cell = row.lastElementChild;
    if (!cell || !historyPlace(location.pathname)) return;
    const host = h("span", { "data-rx": "place-version" });
    const b = button({ label: "Download", icon: iSave, size: "s", kind: "quiet", onPress: () => {
      // read now: Roblox puts other versions into the same row, and other places under the same page
      const place = historyPlace(location.pathname), version = versionOf(row.firstElementChild?.textContent ?? "");
      if (!place || !version) return void toast({ text: "Couldn't read which version this is", kind: "bad" });
      return act(ctx, b, (words, bad) => { if (words) toast({ text: words, kind: bad ? "bad" : "good" }); }, async () => {
        const name = await economyOf(asker(ctx), place).then((x) => text((x as { Name?: unknown }).Name), () => null);
        await savePlace(fromOf(ctx), place, name ?? `place-${place}`, version);
        return `Saved version ${version}`;
      });
    } });
    mount(host, { css: ":host{display:inline-block;margin-right:8px;vertical-align:middle}", signal: ctx.signal }).box.append(b.el);
    return ctx.place(host, { at: () => (row.isConnected ? row.lastElementChild : null), where: "first" });
  });
};
