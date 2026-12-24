// Gives banned friends their real name and avatar back. Roblox's own nodes stay as they are: ours go next to them and theirs are hidden, so
// taking ours away is a full undo, and a card that Roblox uses again for someone else starts clean.
import { h, type Ctx } from "../../../core";
import { thumb } from "../../../core/lookups";
import { ApiError, read } from "../../../core/net";
import { enter, mask, pageCss, tip } from "../../../ui";
import { people } from "../people.shared";
import type { Person } from "../parse.shared";
import { noRealName } from "../person";
import { CARDS, inspect, WATCHED, type Hit } from "./find";
import { isGone, parseUser } from "./names";

const CSS = `
[data-rx-rv-was]{display:none!important}
[data-rx-rv-wait] :is(.avatar-name,.avatar-card-label,img,.text-truncate-end){visibility:hidden}[data-rx-rv-wait] .avatar-card-container.disabled{opacity:1;filter:none}
.rx-rv-meta{max-width:100%;margin-top:2px;font-size:12px;line-height:16px;color:var(--rx-text-muted)}
.rx-rv-chip{display:inline-block;height:20px;padding:0 7px;border-radius:var(--rx-r1);font-weight:600;line-height:20px;background:var(--rx-neg-soft);color:var(--rx-neg)}
.rx-rv-meta~.rx-home-meta>.rx-hm-user{display:none}
.rx-rv-meta>.rx-rv-user{max-width:92px;margin:0 auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
img.rx-rv-img{object-fit:cover;object-view-box:inset(11.9% 28.3% 44.6% 28.3%)}img.rx-rv-full{object-fit:contain}
a.rx-rv-link{display:block}.avatar-card-fullbody:has(>a.rx-rv-pic){position:relative}
a.rx-rv-pic{position:absolute;inset:0;border-radius:50%;pointer-events:auto}a.rx-rv-pic:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px}`; // the box cuts the head out of a full-body picture, like Roblox's own headshots

type Who = Person & { banned: boolean };

export function reveal(ctx: Ctx): void {
  pageCss(CSS); // brings the colours too: on the Friends page nothing else of ours may be there to do it
  let turn: Promise<unknown> = Promise.resolve(); // blank cards are asked about one by one
  const asked = new Map<number, Promise<Who | null>>(); // one question per person: Roblox redraws its cards all the time
  const user = (id: number): Promise<Who | null> => {
    const have = asked.get(id);
    if (have) return have;
    const p = turn.then(() => read(ctx, `https://users.roblox.com/v1/users/${id}`, { maxAge: 600_000, parse: (v) => parseUser(v, id) }))
      .catch((e: unknown) => { if (e instanceof ApiError && [400, 403, 404].includes(e.status)) return null; ctx.after(9_000, () => { asked.delete(id); }); throw e; }); // a refusal is an answer, a failure is not
    asked.set(id, p); turn = p.catch(() => {});
    return p;
  };
  const who = async (hit: Hit): Promise<Who | null> => {
    if (hit.why === "ask") { const p = await user(hit.id); return p && isGone("maybe", hit.name.textContent ?? "", p) ? p : null; } // Roblox already shows the real name: only the picture is moderated
    const p = (await people(ctx, [hit.id])).get(hit.id);
    return p && !noRealName(p.name) && !noRealName(p.displayName) && isGone(hit.why, hit.name.textContent ?? "", p) ? { ...p, banned: true } : null;
  };

  /** Dresses one card. `whole`: everything of ours still stands where it belongs. */
  function dress(card: Element): { whole: () => boolean; undo: () => void } | null {
    const hit = inspect(card), said = hit?.name.textContent, undo: (() => void)[] = [], ours = new Set<Element>(), hidden = new Set<Element>();
    if (!hit) return null;
    let here = true;
    const add = <E extends HTMLElement>(el: E, after: Element): E => { after.after(el); ours.add(el); undo.push(() => el.remove()); return el; };
    const hide = (el: Element) => { el.setAttribute("data-rx-rv-was", ""); hidden.add(el); undo.push(() => el.removeAttribute("data-rx-rv-was")); };
    // our word takes the place of Roblox's: when Roblox has written the class again since, ours is gone and there is nothing to put back
    const lose = (cls: string) => { for (const el of card.querySelectorAll(`.${cls}`)) { el.classList.replace(cls, `rx-was-${cls}`); undo.push(() => el.classList.replace(`rx-was-${cls}`, cls)); } };

    function show(p: Who): void {
      const href = `/users/${p.id}/profile`, cls = hit!.name.className, labels = [...card.querySelectorAll<HTMLElement>(".avatar-card-label")];
      const chip = () => h("span", { class: "rx-rv-chip", title: "Roblox shows this account as deleted. It is banned." }, "Banned"), at = `@${p.name}`;
      card.setAttribute("data-rx-rv", String(p.id)); undo.push(() => card.removeAttribute("data-rx-rv"));
      hide(hit!.name);
      if (!hit!.bare) {
        const text = add(mask(h(hit!.name.matches("a") ? "a" : "span", { class: `${cls} rx-rv-name`, href: hit!.name.getAttribute("href") }, p.displayName), "friends"), hit!.name); // a name that was a link stays one
        void enter(add(h("div", { class: "rx-rv-meta", "data-rx-uid": p.id }, chip(), mask(tip(h("div", { class: "rx-rv-user" }, at), "friends", at), "friends")), text.closest("a") ?? text), { from: "fade" });
        return;
      }
      const link = add(mask(tip(h("a", { class: `${cls} rx-rv-link`, href }, p.displayName), "friends", `${p.displayName} (${at})`), "friends"), hit!.name);
      if (labels[0]) { hide(labels[0]); add(mask(h("div", { class: `${labels[0].className} rx-rv-user` }, at), "friends"), labels[0]); }
      if (p.banned) { if (labels[1]) hide(labels[1]); void enter(add(h("div", { class: "rx-rv-meta", "data-rx-uid": p.id }, chip()), labels[1] ?? labels[0] ?? link), { from: "fade" }); }
      const box = card.querySelector(".avatar-card-fullbody>.avatar-card-image"); // the whole picture is a link, like on a normal friend's card
      if (box && !box.closest("a")) add(h("a", { class: "rx-rv-pic", href, "aria-label": p.displayName }), box);
      lose("icon-blocked"); lose("disabled");
    }
    async function picture(p: Who, again = 2): Promise<void> {
      const src = await (p.banned ? import("./pictures").then((m) => m.picture(p.id)) : thumb(ctx, "users/avatar", p.id)).catch(() => null), box = card.querySelector(".avatar-card-image");
      const good = !!src && await Object.assign(new Image(), { src }).decode().then(() => true, () => false);
      if (!here) return;
      if (src && !good && p.banned) void import("./pictures").then((m) => m.forget(p.id, src)).catch(() => {});
      if (!good) { if (again) ctx.after(95_000, () => { if (here) void picture(p, again - 1); }); return; } // pictures.ts starts a lost one anew after 90 s
      const look = hit!.bare ? "rx-rv-full" : "rx-rv-img", olds = hit!.pictures.filter((i) => i.isConnected), mine: HTMLImageElement[] = [];
      for (const old of olds.length ? olds : [null]) {
        const img = h("img", { src, alt: "", class: `${old?.className ?? ""} ${look}`.trim() });
        await img.decode().catch(() => {});
        if (!here) return;
        if (old) { hide(old); add(img, old); } else if (box) { box.append(img); ours.add(img); undo.push(() => img.remove()); }
        mine.push(img);
      }
      for (const img of mine) void enter(img, { from: "fade" });
    }
    const go = (again: number): void => {
      card.setAttribute("data-rx-rv-wait", ""); // nobody sees "Account Deleted" flash by
      ctx.after(4_000, () => { if (here) card.removeAttribute("data-rx-rv-wait"); }); // but a slow answer leaves no blank card
      void who(hit).then((p) => { if (here && p) { show(p); undo.push(ctx.near(card, () => { if (here) void picture(p); })); } }, () => { if (here && again) ctx.after(again > 2 ? 10_000 : 60_000, () => { if (here) go(again - 1); }); })
        .finally(() => { if (here) card.removeAttribute("data-rx-rv-wait"); });
    };
    go(3);
    return {
      whole() {
        const seen = inspect(card), mine = [...ours];
        return seen?.name === hit.name && seen.name.textContent === said && seen.pictures.length === hit.pictures.length && seen.pictures.every((p, i) => p === hit.pictures[i]) && [...mine, ...hidden].every((el) => card.contains(el))
          && [...card.querySelectorAll("[class*=rx-rv]")].every((el) => mine.some((o) => o.contains(el))); // a copy of ours is not ours
      },
      undo() { here = false; card.removeAttribute("data-rx-rv-wait"); for (const u of undo.reverse()) u(); for (const el of card.querySelectorAll("[class*=rx-rv]")) el.remove(); },
    };
  }

  ctx.each(CARDS, (card) => {
    let now = dress(card), again = 0;
    const fine = () => !now && inspect(card) === null;
    if (fine()) return; // a friend like any other: nothing to wait for
    // Roblox can redraw a part of a card (its picture, its name) without touching the card itself, and writes the name after the card is there
    const parts = new MutationObserver(() => {
      if (fine()) return parts.disconnect();
      if ((now ? now.whole() : !inspect(card)) || again++ >= 20) return; // 20: somebody throws ours out again and again, stop fighting
      now?.undo(); now = dress(card);
    });
    parts.observe(card, { childList: true, characterData: true, subtree: true });
    return () => { parts.disconnect(); now?.undo(); };
  }, { attrs: WATCHED });
}
