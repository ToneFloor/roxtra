// Looks you published to the Marketplace. Roblox lets you publish with Roblox Plus or a subscription of 1,000 Robux a month or more.
import { h } from "../../../../../core";
import { hasPlus, rows, text } from "../../../../../core/lookups";
import { button } from "../../../../../ui";
import { emptyState, skeleton } from "../../../../../ui/flow.shared";
import { textField } from "../../../../../ui/forms.shared";
import { confirm } from "../../../../../ui/window.shared";
import { send } from "../../../api/avatar.shared";
import { isObj } from "../../../look/types";
import { read, type Life } from "../../../net";
import { failed } from "../../../view.shared";
import { LOOK_NAME_MAX, LOOK_TEXT_MAX, publishStep, unpublishStep } from "../../steps";
import { wearCard } from "../add";
import type { Screen } from "../app";
import { cardEl, cardPicture } from "../cards";
import type { Card } from "../lists";
import { catalogLink, openTab } from "../worn";
import { contents } from "./contents";
import { formatRobux } from "../../../look/cost";

type Mine = { id: string; name: string; total: number | null };
const page = (life: Life, me: number, cursor: string): Promise<{ list: Mine[]; next: string | null }> => read(life, `https://apis.roblox.com/look-api/v1/users/${me}/looks?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { private: true, maxAge: 0, parse: (raw) => ({
  next: isObj(raw) && typeof raw["nextCursor"] === "string" && raw["nextCursor"] ? raw["nextCursor"] : null,
  list: rows(raw).flatMap((r) => typeof r["lookId"] === "string" || typeof r["lookId"] === "number" ? [{ id: String(r["lookId"]), name: text(r["name"]) ?? "Look", total: typeof r["totalValue"] === "number" ? r["totalValue"] : null }] : []) }) });
/** null: Roblox did not say. */
async function mayPublish(life: Life, me: number): Promise<boolean | null> {
  const stipend = await read(life, `https://premiumfeatures.roblox.com/v1/users/${me}/subscriptions`, { private: true, maxAge: 600_000, retry: false, parse: (raw) => { const p = isObj(raw) ? raw["subscriptionProductModel"] : null; return isObj(p) && typeof p["robuxStipendAmount"] === "number" ? p["robuxStipendAmount"] : 0; } }).catch((x: unknown) => (x as { status?: number }).status === 404 ? 0 : null); // 404: no subscription
  if (stipend !== null && stipend >= 1000) return true;
  const plus = await hasPlus(life);
  return plus === false && stipend === null ? null : plus;
}
export const screen: Screen = (e, ctx) => {
  const list = h("div", { class: "items" }), foot = h("div"), why = h("p", { class: "small muted", role: "status" });
  let cursor: string | null = "";
  let busy = false;
  /** One question and one request at a time. */
  const once = async (run: () => Promise<void>) => { if (busy) return; busy = true; publish.set({ busy }); try { await run(); } finally { busy = false; publish.set({ busy }); } };
  const publish = button({ label: "Publish this avatar", disabled: true, onPress: () => once(ask) });
  void mayPublish(ctx, e.me).then((yes) => { publish.set({ disabled: yes === false }); why.textContent = yes === false ? "Publishing needs Roblox Plus, or a subscription with 1,000 Robux a month or more." : yes === null ? "Roblox did not say if you can publish. You can try." : ""; });
  async function ask(): Promise<void> {
    const wrong = e.issues()[0], d = e.store.doc;
    if (!e.loaded()) return;
    if (wrong) return e.say(wrong.text, "bad");
    const name = textField({ label: "Name", value: "Untitled Avatar", maxLength: LOOK_NAME_MAX }), about = textField({ label: "Description", value: "An avatar", maxLength: LOOK_TEXT_MAX, rows: 3 });
    if (!await confirm({ title: "Publish this avatar?", confirm: "Publish", body: h("div", { style: { display: "grid", gap: "12px" } }, h("p", null, `Everyone can see and buy this look on the Marketplace, under your name. It has ${d.look.assets.length} items.${d.bg ? " The background is not part of it." : ""}`), name.el, about.el) })) return;
    const title = name.input.value.trim() || "Untitled Avatar", r = await send(ctx, e.me, () => Promise.resolve(publishStep(title, about.input.value.trim() || "An avatar", d.look))).catch((x: unknown) => ({ state: "refused" as const, why: String((x as Error)?.message ?? x) }));
    e.say(r.state === "done" ? `"${title}" is published.` : r.state === "unknown" ? "Roblox did not answer, so it may be published. Look at the list before you try again." : r.why, r.state === "done" ? "good" : "bad");
    if (r.state !== "refused") again();
  }
  async function down(m: Mine): Promise<void> {
    if (!await confirm({ title: `Take "${m.name}" down?`, confirm: "Take down", danger: true, body: h("p", null, "The look leaves the Marketplace for good. You keep the items.") })) return;
    const r = await send(ctx, e.me, async () => { // still there, still that name?
      for (let c: string | null = "", i = 0; c !== null && i < 10; i++) { const p: { list: Mine[]; next: string | null } = await page(ctx, e.me, c), now = p.list.find((x) => x.id === m.id); if (now) return now.name === m.name ? unpublishStep(m.id) : { error: `This look is called "${now.name}" now. Nothing was sent. Look again.` }; c = p.next; }
      return { error: "This look is not in your list any more." };
    }).catch((x: unknown) => ({ state: "refused" as const, why: String((x as Error)?.message ?? x) }));
    e.say(r.state === "done" ? `"${m.name}" is taken down.` : r.state === "unknown" ? "Roblox did not answer, so it may be gone. Look at the list." : r.why, r.state === "done" ? "good" : "bad");
    again();
  }
  const again = () => { list.replaceChildren(); cursor = ""; void more(); };
  async function more(): Promise<void> {
    if (cursor === null) return;
    foot.replaceChildren(skeleton("box", { height: 160 }));
    try {
      const p = await page(ctx, e.me, cursor);
      cursor = p.next === cursor ? null : p.next;
      list.append(...p.list.map((m) => { const c: Card = { key: `Look ${m.id}`, kind: "Look", id: m.id, name: m.name, type: 0 }; return cardEl(e, { name: m.name, line: m.total === null ? "" : formatRobux(m.total), pic: cardPicture(ctx, c), press: () => wearCard(e, c),
        menu: () => [{ label: "What is in it", onPress: () => contents(e, c) }, { label: "Open its page", onPress: () => openTab(catalogLink(m.id, "Look")) }, "line", { label: "Take down", danger: true, onPress: () => void once(() => down(m)) }] }); }));
      foot.replaceChildren(...(cursor ? [button({ label: "Load more", onPress: () => void more() }).el] : list.children.length ? [] : [emptyState({ title: "Nothing published yet" })]));
    } catch (x) { if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load your looks.", x, () => void more())); }
  }
  void more();
  return h("div", { class: "form", style: { maxWidth: "none" } }, h("div", { class: "actions" }, publish.el), why, list, foot);
};
