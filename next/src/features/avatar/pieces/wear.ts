// Wear / Take off on item pages, and "wear this look" for other areas. Reads first; changes only after a yes.
import { h, setting, type Ctx } from "../../../core";
import { button, mount } from "../../../ui";
import { askAndWear } from "../ask.shared";
import { capsFrom, getRules, isWorn, onWorn, planWear, wornNow, type Look } from "../api/avatar.shared";
import { viewer } from "../net";
import type { WearItem, WearOutcome } from "../public";

export async function item(ctx: Ctx, host: HTMLElement, t: WearItem): Promise<boolean> {
  if (!viewer()) return false;
  const [rules, now] = await Promise.all([getRules(ctx), wornNow(ctx)]).catch(() => [null, null] as const);
  // a kind Roblox's avatar can't wear, or an avatar we can't read: no button
  if (!rules || !now || !rules.wearableAssetTypes?.some((x) => x.id === t.assetTypeId)) return false;
  let worn = isWorn(now, t.id);
  const root = mount(host, { signal: ctx.signal, css: `div{display:flex;flex-wrap:wrap;gap:var(--rx-s3);align-items:center}.bad{color:var(--rx-neg)}` });
  const say = h("span", { class: "small muted", role: "status" });
  const go = button({ label: worn ? "Take off" : "Wear", onPress: () => {
    const wear = !worn;
    go.set({ busy: true }); say.textContent = ""; say.className = "small muted";
    void askAndWear(ctx, { title: wear ? `Wear "${t.name}"?` : `Take off "${t.name}"?`, confirm: wear ? "Wear it" : "Take it off", label: wear ? `Wear ${t.name}` : `Take off ${t.name}`,
      edit: (cur) => { const p = planWear(cur, t, wear, rules, capsFrom(setting("avatar.accessoryCap"))); return "error" in p ? p : { ...cur, assets: p.assets }; } })
      .then((r) => { say.textContent = r.state === "done" ? (wear ? "You wear it now." : "You took it off.") : r.text; if (r.state === "refused" || r.state === "unknown") say.className = "small bad"; })
      .finally(() => go.set({ busy: false }));
  } });
  onWorn(ctx, (l) => { worn = isWorn(l, t.id); go.set({ label: worn ? "Take off" : "Wear" }); });
  root.box.append(h("div", null, go.el, say));
  return true;
}
export const look = async (ctx: Ctx, l: Look, o: { title: string }): Promise<WearOutcome> => (await askAndWear(ctx, { title: o.title, confirm: "Wear it", edit: () => l })).state;
