// Reading Roblox's own friend cards: `.friends-content > ul.hlist.avatar-cards > li#<user id>.avatar-card` (seen live 2026-12-16).
import { whoIs, type Life } from "../../../core/net";
import { linkId } from "../home/dom";
import { num } from "../data/read";

export const GRID = "ul.hlist.avatar-cards", CARD = "ul.hlist.avatar-cards>li.avatar-card"; // plain words: public.ts hands it on, and may run nothing
/** Roblox's tab is in the hash. No hash is the friends list. */
export const onFriends = (): boolean => /^(?:#?|#!\/friends(?:[/?].*)?)$/i.test(location.hash);
export const onRequests = (): boolean => /friend-requests/i.test(location.hash);
/** You, on your own list: /users/friends, or /users/<your id>/friends, where the links on your own profile go. null on somebody else's. Throws when Roblox does not say who is signed in: the core tries again later. */
export const owner = async (life: Life): Promise<number | null> => {
  const at = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?users\/(?:(\d+)\/)?friends(?:\/|$)/i.exec(location.pathname);
  if (!at) return null;
  const me = await whoIs(life);
  if (!me) throw new Error("Nobody is signed in, or no answer");
  return !at[1] || Number(at[1]) === me ? me : null;
};

export const cardId = (li: Element): number => (/^[1-9]\d{0,14}$/.test(li.id) ? num(li.id) : linkId(li.querySelector("a.avatar-card-link") ?? li));
/** A banned friend's real name, once the reveal feature has put it there, comes before Roblox's "Account Deleted". */
const nameEl = (li: Element) => li.querySelector("a.rx-rv-link") ?? li.querySelector("a.avatar-name") ?? li.querySelector(".avatar-name");
/** For sorting and labels only. A page script can write it: nothing that acts on the account uses it. */
export const cardName = (li: Element): string => nameEl(li)?.textContent?.trim() || `User ${cardId(li)}`;
/** Not by the grey picture: a normal friend whose avatar was moderated has that one too. */
export const isBanned = (li: Element): boolean => li.hasAttribute("data-rx-rv") || !!li.querySelector(".avatar-card-container.disabled,.icon-blocked,[data-rx-rv-unclass]");
export const avatarBox = (li: HTMLElement): HTMLElement => li.querySelector<HTMLElement>(".avatar-card-fullbody,.avatar") ?? li.querySelector<HTMLElement>(".avatar-card-container") ?? li;

/** Under the name. Next to a revealed name it goes after that one. */
export function putUnderName(li: HTMLElement, el: HTMLElement): void {
  const name = li.querySelector(".avatar-name-container") ?? li.querySelector(".avatar-name:not(.rx-rv-link)") ?? nameEl(li);
  const at = name?.nextElementSibling?.matches("a.rx-rv-link") ? name.nextElementSibling : name;
  if (at) at.after(el); else (li.querySelector(".avatar-card-caption") ?? li).append(el);
}
/** Under the @name (the reveal feature may have written its own): the same place on every card, whatever Roblox says below it. */
export function putUnderAt(li: HTMLElement, el: HTMLElement): void {
  const at = li.querySelector(".avatar-card-label.rx-rv-user") ?? [...li.querySelectorAll(".avatar-card-label")].find((l) => l.textContent?.trim().startsWith("@"));
  if (at) at.after(el); else putUnderName(li, el);
}
/** After Roblox's last grey line and the reveal feature's own lines. */
export function putLast(li: HTMLElement, el: HTMLElement): void {
  const lines = [...li.querySelectorAll(".avatar-card-label")].filter((l) => !l.closest(".rx-rv-meta") && ![...l.classList].some((c) => c.startsWith("rx-")));
  let at: Element | null = lines.at(-1) ?? null;
  if (!at) return void (li.querySelector(".avatar-card-caption") ?? li).append(el);
  while (at.nextElementSibling?.matches(".rx-rv-meta")) at = at.nextElementSibling;
  at.after(el);
}
