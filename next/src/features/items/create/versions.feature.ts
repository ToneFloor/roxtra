// A Download button on every row of a place's version history. Asked for on a press only; Roblox decides who may have the file.
// Derived from RoValra (GPL-3.0) src/content/features/create.roblox.com/versionHistoryDownload.js @4c2206d, https://github.com/NotValra/RoValra. Written new for Roxtra.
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
  ctx.each(ROW, (row: HTMLTableRowElement) => {
    const cell = row.cells[row.cells.length - 1];
    if (!cell || !historyPlace(location.pathname)) return;
    const host = h("span", { "data-rx": "place-version", style: { display: "inline-block", marginInlineEnd: "8px", verticalAlign: "middle" } });
    const b = button({ label: "Download", icon: iSave, size: "s", kind: "quiet", onPress: () => {
      // read now: Roblox puts other versions into the same rows, and other places under the same address
      const id = historyPlace(location.pathname), version = versionOf(row.cells[0]?.textContent ?? "");
      if (id && version) void act(ctx, b, (said) => { if (said) toast({ text: said }); }, async () => {
        const name = await economyOf(asker(ctx), id).then((o) => text((o as { Name?: unknown }).Name), () => null);
        await savePlace(fromOf(ctx), id, name ?? `place-${id}`, version);
        return `Saved version ${version}`;
      });
    } });
    mount(host, { signal: ctx.signal }).box.append(b.el);
    cell.prepend(host);
    return () => host.remove();
  });
};
