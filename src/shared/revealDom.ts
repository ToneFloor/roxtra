// DOM half of "show banned friends' real names and avatars": find the entries Roblox shows as "Account Deleted" / blank picture inside a root
// element, and paint (or undo) the real name, a Banned chip, the @username and the rebuilt picture. No network here (revealRun.ts does that).
//
// Markup it understands:
//  - the Home friends tile (VERIFIED on a logged-in account 2026-12-16, docs/port/specs/live-selectors.md): `.friends-carousel-tile` with two
//    anchors to /users/<id>/profile, the label `[data-testid="friends-carousel-tile-labels"] span.text-truncate-end`, an img in `a.avatar-card-link`.
//  - the native Friends page card (VERIFIED logged in 2026-12-16, live-selectors.md "/users/friends"): `ul.hlist.avatar-cards > li#<user id>.avatar-card`.
//    A banned card there has NO link at all: the id is the li's `id`, the name is `div.text-overflow.avatar-name` ("Account Deleted"), the
//    labels `div.avatar-card-label` ("@Account Deleted", "Inactive"), the picture `span.icon-blocked > img` and the box `.avatar-card-container.disabled`.
//    Revealed as: a real name link to /users/<id>/profile (Roblox's div is hidden, never edited), "@username" in the first label, the Banned
//    tag in place of "Inactive", the full-body picture (these cards show full bodies), and the blocked/disabled look removed.
//  - any other card: the nearest known card element, else the biggest ancestor of a profile link that holds links to that one user only; a
//    label is a leaf element reading "Account Deleted".
import { h } from "./dom";
import { BANNED_CHIP, isDeletedLabel, isPlaceholderSrc, profileId, type Identity, type Signals } from "./reveal";

/** `apply`: set for the native Friends page card without links (revealFcard.ts); everything else is a tile. */
export type Found = { id: number; card: HTMLElement; imgs: HTMLImageElement[]; labels: HTMLElement[]; sig: Signals; apply?: (f: Found, ident: Identity, url: string | null, banned: boolean) => void };
/** The Friends page's own cards (revealFcard.ts NATIVE). Only friends.ts passes it, so Home's bundle leaves that code out. */
export type Native = {
  collect(root: Element, cards: Map<HTMLElement, number>): void;
  find(card: HTMLElement, id: number): Found | null;
  check(ids: number[]): Promise<{ found: Map<number, Identity & { banned: boolean }>; failed: boolean }>;
};

export const LINK = 'a[href*="/users/"]:not(.rx-rv-link,.rx-rv-pic)'; // ours never count as Roblox's links
const KNOWN_CARD = ".friends-carousel-tile, .list-item, li.avatar-card, div.avatar-card, .friend-tile";
export const FCARD = "li.avatar-card[id]";
const LEAF_TAGS = "span, div, p, a, b, i, em, strong, small, label, li, h1, h2, h3, h4, h5, h6"; // the elements a name or label can sit in (no "every element" walk)
const DELETED_TEXT = /account\s+deleted/i; // one textContent read tells a card with no such label (almost all of them) from one that may have it
const NAME_SEL = '[data-testid="friends-carousel-tile-labels"] span.text-truncate-end';
export const MARK = "data-rx-rv";            // on the card: the user id we revealed there
const ORIG_TEXT = "data-rx-rv-orig";   // on a label: its original text
const SET_TEXT = "data-rx-rv-text";    // on a label: the text we put there (Roblox may replace it)
const HIDE = "data-rx-rv-hide";        // on a Roblox element we hide (never removed: React owns it)
const UNCLASS = "data-rx-rv-unclass";  // on a Roblox element we took a class off: the classes to put back
// The rebuilt avatar is a full-body render; show only its head-and-shoulders region like Roblox's own headshots
// (tuned live on the owner's Home row, 2026-12-16). object-view-box crops the source without changing the img's
// layout or hit box, so nothing spills onto neighbouring tiles (a transform did; browsers without it show full body).
export const ORIG_SRC = "data-rx-rv-src";     // on an img: its original src
export const ORIG_SRCSET = "data-rx-rv-srcset";
export const SET_SRC = "data-rx-rv-set";    // on an img: the src we put there (Roblox may replace it on a recycled card)

/** On an entry while its lookup runs: Roblox's "Account Deleted" text, dimmed look and placeholder picture are held back (neutral). */
export const WAIT = "data-rx-rv-wait";
export const REVEAL_CSS = `
[${WAIT}] .avatar-name,[${WAIT}] .avatar-card-label,[${WAIT}] img{visibility:hidden}
[${WAIT}] .avatar-card-container.disabled{opacity:1;filter:none}
.rx-rv-meta{margin-top:2px;max-width:100%;text-align:inherit;line-height:1.25;font-size:12px;color:var(--rx-text)}
.rx-rv-chip{font-size:12px;padding:0 8px;border-radius:999px;background:var(--rx-neg-soft);color:var(--rx-neg);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--rx-neg) 35%,transparent)}
.rx-rv-user{opacity:.8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:92px;margin:1px auto 0}
img.rx-rv-img{object-fit:cover;object-view-box:inset(11.9% 28.3% 44.6% 28.3%)}
[${HIDE}]{display:none!important}
img.rx-rv-full{object-fit:contain}
.rx-rv-fmeta{display:block;margin-top:3px;line-height:1}
a.rx-rv-link{display:block}
.avatar-card-fullbody:has(>a.rx-rv-pic){position:relative}a.rx-rv-pic{position:absolute;inset:0;border-radius:50%;pointer-events:auto}
.avatar-card-fullbody>a.rx-rv-pic:focus-visible{outline-offset:-2px}`; // beats theme.ts's rx- ring offset so the ring stays inside the circle

const isLeaf = (el: Element): boolean => !el.children.length && !!el.textContent?.trim() && !el.closest(".rx-rv-meta, .rx-rv-link");

function cardOf(a: HTMLElement, id: number, root: Element): HTMLElement {
  const known = a.closest<HTMLElement>(KNOWN_CARD);
  if (known && root.contains(known)) return known;
  let card = a;
  for (let i = 0; i < 6 && card.parentElement && card.parentElement !== root; i++) {
    const p = card.parentElement;
    const other = [...p.querySelectorAll<HTMLElement>(LINK)].some((x) => { const o = profileId(x.getAttribute("href")); return o !== null && o !== id; });
    if (other || p.querySelectorAll("img").length > 3) break;
    card = p;
  }
  return card;
}

/** The first name-like leaf of a card: inside a profile link that holds no picture. */
function nameLeaf(card: HTMLElement): HTMLElement | null {
  const home = card.querySelector<HTMLElement>(NAME_SEL);
  if (home) return home;
  for (const a of card.querySelectorAll<HTMLElement>(LINK)) {
    if (profileId(a.getAttribute("href")) === null || a.querySelector("img")) continue;
    const leaf = [...a.querySelectorAll<HTMLElement>(LEAF_TAGS)].find(isLeaf) ?? (isLeaf(a) ? a : null);
    if (leaf) return leaf;
  }
  return null;
}

/** Every entry under `root` that Roblox shows as deleted (and has not been fully revealed yet). No network. */
export function findDeleted(root: Element, native?: Native): Found[] {
  const cards = new Map<HTMLElement, number>();
  for (const a of root.querySelectorAll<HTMLElement>(LINK)) {
    const id = profileId(a.getAttribute("href"));
    if (!id) continue;
    const card = cardOf(a, id, root);
    if (!cards.has(card)) cards.set(card, id);
  }
  native?.collect(root, cards);
  const out: Found[] = [];
  for (const [card, id] of cards) {
    if (native && card.matches(FCARD) && !card.querySelector(LINK)) { const f = native.find(card, id); if (f) out.push(f); continue; }
    const imgs = [...card.querySelectorAll<HTMLImageElement>("img")];
    const hashImgs = imgs.filter((i) => isPlaceholderSrc(i.getAttribute("src")));
    const labelLeaves = DELETED_TEXT.test(card.textContent ?? "") ? [...card.querySelectorAll<HTMLElement>(LEAF_TAGS)].filter((el) => isLeaf(el) && isDeletedLabel(el.textContent)) : [];
    const named = nameLeaf(card);
    const labelHit = labelLeaves.length > 0, hashHit = hashImgs.length > 0;
    const ours = card.getAttribute(MARK) === String(id);
    const labels = labelHit ? labelLeaves : named ? [named] : [];
    const meta = !!card.querySelector(".rx-rv-meta");
    if (!(labelHit || (hashHit && labels.length) || (ours && (hashHit || !meta)))) continue;
    const avatar = card.querySelector<HTMLImageElement>('a[href*="/users/"] img');
    out.push({
      id, card, labels, imgs: hashHit ? hashImgs : avatar ? [avatar] : [],
      sig: { labelHit, hashHit, labelText: labels[0]?.textContent ?? "", ours },
    });
  }
  return out;
}

export function unclass(el: Element, cls: string) {
  if (!el.classList.contains(cls)) return;
  const had = (el.getAttribute(UNCLASS) ?? "").split(" ").filter(Boolean);
  if (!had.includes(cls)) el.setAttribute(UNCLASS, [...had, cls].join(" "));
  el.classList.remove(cls);
}
export const hide = (el: Element | undefined) => { if (el && !el.hasAttribute(HIDE)) el.setAttribute(HIDE, ""); };

/** Sets an element's text without replacing the text node React owns (a single text child is edited in place). */
function setText(el: HTMLElement, text: string) {
  if (el.textContent === text) return;
  const t = el.firstChild;
  if (el.childNodes.length === 1 && t?.nodeType === 3) (t as Text).data = text; else el.textContent = text;
}

/** Our text on a Roblox label, keeping its own to restore. */
export function relabel(l: HTMLElement, text: string) {
  if (!l.hasAttribute(ORIG_TEXT)) l.setAttribute(ORIG_TEXT, l.textContent ?? "");
  setText(l, text);
  if (l.getAttribute(SET_TEXT) !== text) l.setAttribute(SET_TEXT, text);
}

/** Paints the real name, chip, @username and (when known) the picture. Idempotent: it changes nothing that is already right, so a watcher never loops. */
export function applyReveal(f: Found, ident: Identity, url: string | null, banned = true): void {
  if (f.apply) return f.apply(f, ident, url, banned);
  const { card } = f;
  if (card.getAttribute(MARK) !== String(ident.id)) card.setAttribute(MARK, String(ident.id));
  for (const l of f.labels) relabel(l, ident.displayName);
  let meta = card.querySelector<HTMLElement>(".rx-rv-meta");
  if (!meta) {
    meta = h("div", { class: "rx-rv-meta", "data-rx-uid": ident.id },
      h("span", { class: "rx-rv-chip", title: "Roblox shows this account as deleted; it is banned" }, BANNED_CHIP),
      h("div", { class: "rx-rv-user", title: `@${ident.name}` }, `@${ident.name}`));
    const anchor = f.labels[0]?.closest("a") ?? f.labels[0];
    if (anchor?.parentElement) anchor.after(meta); else card.append(meta);
  }
  if (!url) return;
  for (const img of f.imgs) {
    if (!img.hasAttribute(ORIG_SRC)) img.setAttribute(ORIG_SRC, img.getAttribute("src") ?? "");
    const set = img.getAttribute("srcset");
    if (set !== null) { if (!img.hasAttribute(ORIG_SRCSET)) img.setAttribute(ORIG_SRCSET, set); img.removeAttribute("srcset"); }
    if (img.getAttribute("src") !== url) img.setAttribute("src", url);
    if (img.getAttribute(SET_SRC) !== url) img.setAttribute(SET_SRC, url);
    img.classList.add("rx-rv-img");
  }
}

/** Undoes everything applyReveal did under `root` (setting turned off, page left). */
export function restoreAll(root: Element): void {
  for (const l of root.querySelectorAll<HTMLElement>(`[${ORIG_TEXT}]`)) {
    if (l.textContent === l.getAttribute(SET_TEXT)) setText(l, l.getAttribute(ORIG_TEXT) ?? ""); // still our text (Roblox's own update is kept)
    l.removeAttribute(ORIG_TEXT); l.removeAttribute(SET_TEXT);
  }
  for (const i of root.querySelectorAll<HTMLImageElement>(`img[${ORIG_SRC}]`)) {
    if (i.getAttribute("src") === i.getAttribute(SET_SRC)) { // still our picture: Roblox's goes back (a picture Roblox put in since is kept)
      i.setAttribute("src", i.getAttribute(ORIG_SRC) ?? "");
      const set = i.getAttribute(ORIG_SRCSET);
      if (set !== null) i.setAttribute("srcset", set);
    }
    i.removeAttribute(ORIG_SRC); i.removeAttribute(ORIG_SRCSET); i.removeAttribute(SET_SRC); i.classList.remove("rx-rv-img", "rx-rv-full");
  }
  for (const e of root.querySelectorAll(`[${UNCLASS}]`)) { e.classList.add(...(e.getAttribute(UNCLASS) ?? "").split(" ").filter(Boolean)); e.removeAttribute(UNCLASS); }
  drop(root);
}

/** Removes what we added under `root` (links, chip, hiding, marker, saved originals); Roblox's own text, pictures and classes are left as they are. */
export function drop(root: Element): void {
  for (const e of root.querySelectorAll(`[${ORIG_TEXT}],[${ORIG_SRC}],[${UNCLASS}]`)) [ORIG_TEXT, SET_TEXT, ORIG_SRC, ORIG_SRCSET, SET_SRC, UNCLASS].forEach((a) => e.removeAttribute(a));
  root.querySelectorAll(`[${HIDE}]`).forEach((e) => e.removeAttribute(HIDE));
  root.querySelectorAll(".rx-rv-meta, a.rx-rv-link, a.rx-rv-pic, img.rx-rv-add").forEach((m) => m.remove());
  root.querySelectorAll(`[${MARK}]`).forEach((c) => c.removeAttribute(MARK));
  root.removeAttribute(MARK);
}

/** The element that holds a page's friend cards, found from its first profile link: the nearest ancestor that holds cards of two or more people, else two levels above the card. `scope` is the outer bound. */
export function listRoot(first: HTMLElement, scope: Element): Element {
  const id = profileId(first.getAttribute("href"));
  const card = id ? cardOf(first, id, scope) : first;
  const ids = (el: Element) => new Set([...el.querySelectorAll<HTMLElement>(LINK)].map((x) => profileId(x.getAttribute("href"))).filter((x) => x !== null));
  let p = card.parentElement;
  for (let i = 0; p && scope.contains(p) && i < 6; i++, p = p.parentElement) if (ids(p).size >= 2) return p;
  const up = card.parentElement?.parentElement;
  return up && scope.contains(up) ? up : scope;
}
