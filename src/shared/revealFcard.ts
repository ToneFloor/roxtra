// Friends page only: Roblox's native cards without links (banned "Account Deleted", grey "Unavailable" stand-ins).
// friends.ts passes NATIVE to startReveal; Home never imports this file, so its bundle stays small.
import { h } from "./dom";
import { BANNED_CHIP, isDeletedLabel, isPlaceholderSrc, type Identity } from "./reveal";
import { checkUsers } from "./revealApi";
import { FCARD, LINK, MARK, ORIG_SRC, ORIG_SRCSET, SET_SRC, drop, hide, relabel, restoreAll, unclass, type Found, type Native } from "./revealDom";

const fcardId = (li: Element): number | null => (/^[1-9]\d{0,14}$/.test(li.id) ? Number(li.id) : null);

/** Native Friends page cards: the id is the li's own id (a banned card there has no link at all). */
function collect(root: Element, cards: Map<HTMLElement, number>): void {
  // (also our marked Friends cards that lost their id, so nothing of the old user stays on them)
  const lis = root.matches?.(FCARD) ? [root as HTMLElement] : [...root.querySelectorAll<HTMLElement>(`${FCARD}, li.avatar-card[${MARK}]`)];
  for (const li of lis) {
    if (!li.matches(FCARD) && !li.querySelector("a.rx-rv-link")) continue; // a marked card of the linked (tile) path
    const id = fcardId(li), mark = li.getAttribute(MARK), native = li.querySelector(LINK);
    // a recycled card keeps nothing of the old user: with Roblox's own links (a normal friend, React rewrote it) only our additions go;
    // as another banned card (React changed only the id) its text, picture and look go back to Roblox's too
    if (mark && native) drop(li); else if (mark && mark !== String(id)) restoreAll(li);
    if (id && !cards.has(li) && !li.querySelector(LINK)) cards.set(li, id);
  }
}

/** Roblox's own labels of a Friends page card (ours excluded; hidden ones kept so the positions stay the same). */
const cardLabels = (card: HTMLElement): HTMLElement[] =>
  [...card.querySelectorAll<HTMLElement>(".avatar-card-label")].filter((l) => !l.closest(".rx-rv-meta") && ![...l.classList].some((c) => c.startsWith("rx-")));

/** A native Friends page card without links: "Account Deleted" in its name div (banned), or a grey stand-in with no real name on it
 *  ("Unavailable" / "@Unavailable", any picture), or the placeholder picture. Only the first is taken as banned without asking (`check`). */
function findFcard(card: HTMLElement, id: number): Found | null {
  const name = card.querySelector<HTMLElement>(".avatar-name:not(.rx-rv-link)");
  const t = name?.textContent?.trim() ?? "";
  const stand = /^unavailable$/i.test(t) && !!card.querySelector(".avatar-card-container.disabled") && cardLabels(card)[0]?.textContent?.trim().toLowerCase() === "@unavailable";
  const imgs = [...card.querySelectorAll<HTMLImageElement>("img")];
  const hashImgs = imgs.filter((i) => isPlaceholderSrc(i.getAttribute("src")));
  const labelHit = !!name && isDeletedLabel(name.textContent);
  const hashHit = hashImgs.length > 0 || stand; // Roblox's "Unavailable" stand-in counts like its placeholder picture
  const ours = card.getAttribute(MARK) === String(id);
  if (!(labelHit || (hashHit && name) || ours)) return null;
  const pic = card.querySelector<HTMLImageElement>(".avatar-card-image img");
  return {
    id, card, apply: applyFcard, labels: name ? [name] : [], imgs: hashImgs.length ? hashImgs : pic ? [pic] : [],
    sig: { labelHit, hashHit, labelText: name?.textContent ?? "", ours, check: !labelHit },
  };
}

/** The Friends page card: a real name link (Roblox's "Account Deleted" div hidden), "@username" in the first label, the Banned tag in
 *  place of the second ("Inactive"), the blocked/disabled look removed, the full-body picture. A user who is not banned gets no tag and
 *  keeps Roblox's second label. Idempotent. */
function applyFcard(f: Found, ident: Identity, url: string | null, banned: boolean): void {
  const { card } = f;
  if (card.getAttribute(MARK) !== String(ident.id)) card.setAttribute(MARK, String(ident.id));
  const name = f.labels[0];
  const href = `/users/${ident.id}/profile`;
  let link = card.querySelector<HTMLAnchorElement>("a.rx-rv-link");
  if (!link) {
    link = h("a", { class: "text-overflow avatar-name rx-rv-link", href, title: `${ident.displayName} (@${ident.name})` }, ident.displayName);
    if (name?.parentElement) name.after(link); else (card.querySelector(".avatar-card-caption") ?? card).prepend(link);
  } else {
    if (link.getAttribute("href") !== href) link.setAttribute("href", href);
    if (link.textContent !== ident.displayName) link.textContent = ident.displayName;
  }
  hide(name);
  // the picture links like a normal friend's: an empty overlay over Roblox's avatar box (its nodes are never moved), same href as the name
  const span = card.querySelector(".avatar-card-image");
  const box = span?.parentElement?.matches(".avatar-card-fullbody") && !span.closest("a") ? span.parentElement : null; // known photo box only
  let pic: HTMLAnchorElement | null = null;
  for (const a of card.querySelectorAll<HTMLAnchorElement>("a.rx-rv-pic")) if (!pic && box && a.parentElement === box) pic = a; else a.remove();
  if (span && box) {
    if (!pic) span.after(pic = h("a", { class: "rx-rv-pic", href }));
    if (pic.getAttribute("href") !== href) pic.setAttribute("href", href);
    if (pic.getAttribute("aria-label") !== ident.displayName) pic.setAttribute("aria-label", ident.displayName);
  }
  const labs = cardLabels(card);
  if (labs[0]) relabel(labs[0], `@${ident.name}`);
  if (banned) hide(labs[1]);
  if (banned && !card.querySelector(".rx-rv-meta")) {
    const meta = h("div", { class: "rx-rv-meta rx-rv-fmeta", "data-rx-uid": ident.id },
      h("span", { class: "rx-rv-chip", title: "Roblox shows this account as deleted; it is banned" }, BANNED_CHIP));
    const at = labs[1] ?? labs[0] ?? link;
    at.after(meta);
  }
  card.querySelectorAll(".icon-blocked").forEach((e) => unclass(e, "icon-blocked"));
  card.querySelectorAll(".avatar-card-container.disabled").forEach((e) => unclass(e, "disabled"));
  // a stand-in card may have a picture box with no picture element: ours goes in (and out again once Roblox puts its own there)
  let imgs = f.imgs;
  const own = span?.querySelector<HTMLImageElement>("img.rx-rv-add");
  if (own && span?.querySelector("img:not(.rx-rv-add)")) own.remove();
  else if (url && span && !imgs.length) imgs = [own ?? span.appendChild(h("img", { class: "rx-rv-add", alt: "" }))];
  if (!url) return;
  for (const img of imgs) {
    if (!img.hasAttribute(ORIG_SRC)) img.setAttribute(ORIG_SRC, img.getAttribute("src") ?? "");
    const set = img.getAttribute("srcset");
    if (set !== null) { if (!img.hasAttribute(ORIG_SRCSET)) img.setAttribute(ORIG_SRCSET, set); img.removeAttribute("srcset"); }
    if (img.getAttribute("src") !== url) img.setAttribute("src", url);
    if (img.getAttribute(SET_SRC) !== url) img.setAttribute(SET_SRC, url);
    if (!img.classList.contains("rx-rv-full")) img.classList.add("rx-rv-full");
  }
}

export const NATIVE: Native = { collect, find: findFcard, check: checkUsers };
