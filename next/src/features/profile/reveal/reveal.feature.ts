// Gives banned friends their real name and avatar back. Roblox's own nodes stay as they are: ours go next to them and theirs are hidden, so
// taking ours away is a full undo, and a card that Roblox uses again for someone else starts clean.
import { h, type Feature, type Start } from "../../../core";
import { batch, read, thumb } from "../../../core/net";
import { enter, mask } from "../../../ui";
import { lateMark } from "../late.shared";
import { people } from "../page.shared";
import type { Person } from "../parse.shared";
import { noRealName } from "../person";
import { CARDS, inspect, WATCHED, type Hit } from "./find";
import { isGone, parseUser } from "./names";
import { bannedPicture } from "./picture.shared";

export const feature: Feature = { on: "friends.revealBanned", pages: ["home", "friends"], when: { near: lateMark("reveal") } };

const CSS = `
[data-rx-rv-was]{display:none!important}
[data-rx-rv-wait] :is(.avatar-name,.avatar-card-label,img,.text-truncate-end){visibility:hidden}[data-rx-rv-wait] .avatar-card-container.disabled{opacity:1;filter:none}
.rx-rv-meta{max-width:100%;margin-top:2px;font-size:12px;line-height:16px;color:var(--rx-text-muted)}
.rx-rv-chip{display:inline-block;padding:0 8px;border-radius:var(--rx-pill);background:var(--rx-neg-soft);color:var(--rx-neg)}
.rx-rv-user{max-width:92px;margin:0 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
img.rx-rv-img{object-fit:cover;object-view-box:inset(11.9% 28.3% 44.6% 28.3%)}img.rx-rv-full{object-fit:contain}
a.rx-rv-link{display:block}.avatar-card-fullbody:has(>a.rx-rv-pic){position:relative}
a.rx-rv-pic{position:absolute;inset:0;border-radius:50%;pointer-events:auto}a.rx-rv-pic:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px}`; // the box cuts the head out of a full-body picture, like Roblox's own headshots

type Who = Person & { banned: boolean };

export const start: Start = (ctx) => {
  ctx.style(CSS);
  const name = batch<number, Person>({ max: 200, load: (ids) => people(ctx, ids) });
  let turn: Promise<unknown> = Promise.resolve(); // blank cards are asked about one by one
  const user = (id: number): Promise<Who | null> => { const p = turn.then(() => read(ctx, `https://users.roblox.com/v1/users/${id}`, { ttl: 600_000, parse: (v) => parseUser(v, id) })); turn = p.catch(() => {}); return p; };
  const who = async (hit: Hit): Promise<Who | null> => {
    if (hit.why === "ask") return user(hit.id);
    const p = await name(hit.id);
    return p && !noRealName(p.name) && !noRealName(p.displayName) && isGone(hit.why, hit.name.textContent ?? "", p) ? { ...p, banned: true } : null;
  };

  ctx.each(CARDS, (card) => {
    const hit = inspect(card), undo: (() => void)[] = [];
    if (!hit) return;
    let here = true;
    const add = <E extends HTMLElement>(el: E, after: Element): E => { after.after(el); undo.push(() => el.remove()); return el; };
    const hide = (el: Element) => { el.setAttribute("data-rx-rv-was", ""); undo.push(() => el.removeAttribute("data-rx-rv-was")); };
    // our word takes the place of Roblox's: when Roblox has written the class again since, ours is gone and there is nothing to put back
    const lose = (cls: string) => { for (const el of card.querySelectorAll(`.${cls}`)) { el.classList.replace(cls, `rx-was-${cls}`); undo.push(() => el.classList.replace(`rx-was-${cls}`, cls)); } };

    function show(p: Who): void {
      const href = `/users/${p.id}/profile`, cls = hit!.name.className, labels = [...card.querySelectorAll<HTMLElement>(".avatar-card-label")];
      const chip = () => h("span", { class: "rx-rv-chip", title: "Roblox shows this account as deleted. It is banned." }, "Banned"), at = `@${p.name}`;
      card.setAttribute("data-rx-rv", String(p.id)); undo.push(() => card.removeAttribute("data-rx-rv"));
      hide(hit!.name);
      if (!hit!.bare) {
        const text = add(mask(h("span", { class: `${cls} rx-rv-name` }, p.displayName), "friends"), hit!.name);
        void enter(add(h("div", { class: "rx-rv-meta", "data-rx-uid": p.id }, chip(), mask(h("div", { class: "rx-rv-user", title: at }, at), "friends")), text.closest("a") ?? text), { from: "fade" });
        return;
      }
      const link = add(mask(h("a", { class: `${cls} rx-rv-link`, href, title: `${p.displayName} (${at})` }, p.displayName), "friends"), hit!.name);
      if (labels[0]) { hide(labels[0]); add(mask(h("div", { class: `${labels[0].className} rx-rv-user` }, at), "friends"), labels[0]); }
      if (p.banned) { if (labels[1]) hide(labels[1]); void enter(add(h("div", { class: "rx-rv-meta", "data-rx-uid": p.id }, chip()), labels[1] ?? labels[0] ?? link), { from: "fade" }); }
      const box = card.querySelector(".avatar-card-fullbody>.avatar-card-image"); // the whole picture is a link, like on a normal friend's card
      if (box && !box.closest("a")) add(h("a", { class: "rx-rv-pic", href, "aria-label": p.displayName }), box);
      lose("icon-blocked"); lose("disabled");
    }
    async function picture(p: Who): Promise<void> {
      const src = await (p.banned ? bannedPicture(p.id) : thumb(ctx, "users/avatar", p.id)).catch(() => null), box = card.querySelector(".avatar-card-image");
      if (!src || !here) return;
      const look = hit!.bare ? "rx-rv-full" : "rx-rv-img", olds = hit!.pictures.filter((i) => i.isConnected), mine: HTMLImageElement[] = [];
      for (const old of olds.length ? olds : [null]) {
        const img = h("img", { src, alt: "", class: `${old?.className ?? ""} ${look}`.trim() });
        await img.decode().catch(() => {});
        if (!here) return;
        if (old) { hide(old); add(img, old); } else if (box) { box.append(img); undo.push(() => img.remove()); }
        mine.push(img);
      }
      for (const img of mine) void enter(img, { from: "fade" });
    }
    const go = (again: number): void => {
      card.setAttribute("data-rx-rv-wait", ""); // nobody sees "Account Deleted" flash by
      void who(hit).then((p) => { if (here && p) { show(p); ctx.near(card, () => { if (here) void picture(p); }); } }, () => { if (here && again) ctx.after(60_000, () => { if (here) go(again - 1); }); })
        .finally(() => { if (here) card.removeAttribute("data-rx-rv-wait"); });
    };
    go(2);
    return () => { here = false; card.removeAttribute("data-rx-rv-wait"); for (const u of undo.reverse()) u(); };
  }, { attrs: WATCHED });
};
