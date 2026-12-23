// Look at someone else's avatar and outfits, and try them on.
import { h } from "../../../../../core";
import { id, person, rows, text } from "../../../../../core/lookups";
import { button } from "../../../../../ui";
import { avatar, chip, emptyState, skeleton } from "../../../../../ui/flow.shared";
import { searchField } from "../../../../../ui/forms.shared";
import { outfitPage } from "../../../api/avatar.shared";
import { readAvatar } from "../../../look/read";
import { userAvatarUrl } from "../../../look/steps";
import { read, type Life } from "../../../net";
import { failed, picture } from "../../../view.shared";
import { wearCard, wearLater } from "../add";
import type { Screen } from "../app";
import { cardEl } from "../cards";
import type { Card } from "../lists";
import { readBackground } from "../now";
import { contents, showLook } from "./contents";

type User = { id: number; name: string; shown: string };
async function byName(life: Life, name: string): Promise<User | null> {
  if (/^\d{1,15}$/.test(name)) { const p = await person(life, Number(name)); return p ? { id: p.id, name: p.name, shown: p.displayName } : null; }
  return read(life, "https://users.roblox.com/v1/usernames/users", { body: { usernames: [name], excludeBannedUsers: false }, maxAge: 60_000, parse: (raw) => { const r = rows(raw)[0], n = id(r?.["id"]); return r && n ? { id: n, name: text(r["name"]) ?? name, shown: text(r["displayName"]) ?? name } : null; } });
}
const suggest = (life: Life, q: string): Promise<User[]> => read(life, `https://apis.roblox.com/search-api/omni-search?verticalType=user&searchQuery=${encodeURIComponent(q)}&pageToken=&globalSessionId=${crypto.randomUUID()}&sessionId=${crypto.randomUUID()}`, { maxAge: 60_000, parse: (raw) =>
  rows(raw, "searchResults").flatMap((g) => Array.isArray(g["contents"]) ? (g["contents"] as Record<string, unknown>[]) : []).flatMap((c) => { const n = id(c["contentId"]), name = text(c["username"]); return n && name ? [{ id: n, name, shown: text(c["displayName"]) ?? name }] : []; }).slice(0, 6) });

export const screen: Screen = (e, ctx) => {
  const tips = h("div", { class: "actions", "aria-label": "Suggestions" }), out = h("div");
  let turn = 0, lost: HTMLElement | null = null; // a search that failed. It goes when the user types on, and takes its own next try along
  const find = searchField({ label: "User name or ID", placeholder: "User name or ID", onSearch: (q) => void look(q.trim()) });
  const go = (name: string): void => { const mine = ++turn; tips.replaceChildren(); byName(ctx, name).then((u) => { if (mine !== turn) return; if (u) open(u); else out.replaceChildren(emptyState({ title: "Nobody has that name" })); }, (x: unknown) => { if (mine === turn && !ctx.signal.aborted) out.replaceChildren(lost = failed("Couldn't look up that user.", x, () => { out.replaceChildren(skeleton("text", { count: 2 })); go(name); })); }); };
  find.input.addEventListener("keydown", (k) => { if (k.isTrusted && k.key === "Enter" && find.input.value.trim()) go(find.input.value.trim().replace(/^@/, "")); });
  async function look(q: string): Promise<void> {
    const mine = ++turn; lost?.remove();
    if (q.length < 3) { tips.replaceChildren(); return; }
    const list = await suggest(ctx, q.replace(/^@/, "")).catch(() => []);
    if (mine === turn && !ctx.signal.aborted) tips.replaceChildren(...list.map((u) => chip({ label: u.shown === u.name ? u.name : `${u.shown} (@${u.name})`, onPress: () => { turn++; tips.replaceChildren(); open(u); } }).el));
  }
  function open(u: User): void {
    const grid = h("div", { class: "items" }), foot = h("div");
    out.replaceChildren(h("section", null, h("div", { class: "head", style: { padding: "0" } }, avatar({ name: u.shown, size: 32 }), h("h2", null, u.shown)), grid, foot));
    const worn = async () => { const [l, bg] = await Promise.all([read(e.ctx, userAvatarUrl(u.id), { parse: readAvatar, maxAge: 60_000 }), read(e.ctx, `https://avatar.roblox.com/v4/avatar/users/${u.id}?selectionTypes=0&selectionTypes=1&selectionTypes=2&selectionTypes=3&selectionTypes=4&selectionTypes=5&selectionTypes=6`, { parse: readBackground, maxAge: 60_000, retry: false }).catch(() => undefined)]); return { look: l, bg, kind: "own" as const }; };
    grid.append(cardEl(e, { name: "Current avatar", line: "What they wear now", pic: picture(ctx, "users/avatar", u.id), press: () => wearLater(e, true, worn), menu: () => [{ label: "What is in it", onPress: () => showLook(e, u.shown, worn) }] }));
    let next: string | null = "";
    const more = async (): Promise<void> => {
      if (next === null) return;
      foot.replaceChildren(skeleton("box", { height: 160 }));
      try {
        const p = await outfitPage(ctx, u.id, next);
        next = p.next && p.next !== next ? p.next : null;
        grid.append(...p.data.map((o) => { const c: Card = { key: `Outfit ${o.id}`, kind: "Outfit", id: o.id, name: o.name, type: 3 }; return cardEl(e, { name: o.name, pic: picture(ctx, "users/outfits", o.id), press: () => wearCard(e, c), menu: () => [{ label: "What is in it", onPress: () => contents(e, c) }] }); }));
        foot.replaceChildren(...(next ? [button({ label: "Load more", onPress: () => void more() }).el] : []));
      } catch (x) { if (!ctx.signal.aborted) foot.replaceChildren(failed("Couldn't load the outfits.", x, () => void more())); }
    };
    void more();
  }
  return h("div", { class: "form", style: { maxWidth: "none" } }, find.el, tips, out);
};
