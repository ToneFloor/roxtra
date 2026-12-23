// Every saved version of an asset you may edit, each with a Download button. Asked for on a press only, never changes anything.
import { h, report, type Ctx } from "../../../core";
import { button } from "../../../ui";
import { collapse, enterAll } from "../../../ui/flow.shared";
import { date, dateTime } from "../../../core/format";
import { asker, statusOf } from "../ask";
import { parseVersions } from "../parse.shared";
import { act, fromOf } from "./buttons";
import { saveModel } from "./fetch.shared";

export const VERSIONS_CSS = `.vers{max-height:264px;overflow:auto;margin-top:8px}.vers li{display:flex;align-items:center;gap:12px;min-height:40px}.vers li>b{min-width:44px}.vers li>span{flex:1}`;
export function versions(ctx: Ctx, id: number, name: string, say: (text: string) => void): { button: HTMLElement; list: HTMLElement } {
  const ask = asker(ctx), rows = h("ul"), more = button({ label: "Load more", kind: "quiet", size: "s", onPress: () => void act(ctx, more, say, () => load().catch((e: unknown) => { report(ctx.name, e); return "Couldn't load more versions."; })) });
  const list = h("div", { hidden: true }, h("div", { class: "vers" }, rows, more.el));
  let cursor = "", loaded = false, open = false;
  const load = async (): Promise<void> => {
    const r = await ask(`https://develop.roblox.com/v1/assets/${id}/saved-versions?limit=25&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { parse: parseVersions, private: true, maxAge: 60_000, retry: false });
    if (ctx.signal.aborted) return;
    const fresh = r.list.map((v) => {
      const b = button({ label: "Download", size: "s", kind: "quiet", onPress: () => void act(ctx, b, say, () => saveModel(fromOf(ctx), id, name, v.n)) });
      b.el.setAttribute("aria-label", `Download version ${v.n}`);
      return h("li", null, h("b", { class: "num" }, `v${v.n}`), h("span", { class: "muted", title: v.created ? dateTime(v.created) : null }, v.created ? date(v.created) : ""), b.el);
    });
    if (!fresh.length && !loaded) fresh.push(h("li", null, "No saved versions."));
    rows.append(...fresh); void enterAll(fresh);
    cursor = r.next ?? ""; more.el.hidden = !cursor; loaded = true;
  };
  const b = button({ label: "Versions", size: "s", onPress: () => void act(ctx, b, say, async () => {
    if (!loaded) try { await load(); } catch (e) { if (ctx.signal.aborted) return; report(ctx.name, e); return [401, 403].includes(statusOf(e)) ? "Only people who can edit this asset can see its versions." : "Couldn't load the versions."; }
    open = !open;
    b.el.setAttribute("aria-expanded", String(open)); void collapse(list, open);
  }) });
  b.el.title = "Every saved version of this asset (yours only)"; b.el.setAttribute("aria-expanded", "false");
  return { button: b.el, list };
}
