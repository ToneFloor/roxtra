// The hover card itself: who a player is and what they wear, or what a community is. Public Roblox data, read once per card and kept a few minutes.
import { h, type Ctx } from "../../../core";
import { date, many, short } from "../../../core/format";
import { person, thumb } from "../../../core/lookups";
import { whoIs, type Life } from "../../../core/net";
import { button, enter, exit, mask, mount, tip } from "../../../ui";
import { badge, skeleton, swap } from "../../../ui/flow.shared";
import { colorList, isShowcaseAsset, outfitsPanel, wornLook } from "../../avatar/public";
import { groupIcon, loadGroup } from "../../communities/public";
import { bannedPicture, readStatus } from "../../profile/public";
import { presences } from "../data/api.shared";
import { EMPTY_CATS } from "../data/cats";
import { factsOf, loadCache, lookUp } from "../data/facts.shared";
import { statusLine } from "../data/presence";
import { readCats } from "../data/saved.shared";
import { computeTags } from "../data/tagrules.shared";
import { placeFor, type Box, type Who } from "./rules";

export interface Card {
  readonly host: HTMLElement;
  isOpen(): boolean;
  /** The keyboard is in the card. */
  focused(): boolean;
  enter(): boolean;
  /** This point is on one of Roblox's own cards near the link. */
  inNative(x: number, y: number): boolean;
  open(link: HTMLElement, who: Who): void;
  close(): void;
  gone(): void;
}

const WIDTH = 320, SHOWN = 12;
const DOT = { ingame: "--rx-pos", online: "--rx-text-strong", studio: "--rx-warn", offline: "--rx-text-muted", unknown: "--rx-text-muted" } as const;
const CSS = `.card{box-sizing:border-box;width:${WIDTH}px;max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-2);box-shadow:var(--rx-shadow-2)}
.in{display:grid;gap:12px}.top{display:flex;gap:12px;align-items:center}.pic{flex:none;width:72px;height:72px;border-radius:50%;overflow:hidden;background:var(--rx-surface-3)}.pic.square{border-radius:var(--rx-r2)}.pic>img{display:block;width:100%;height:100%;object-fit:cover}
.who{display:grid;gap:2px;min-width:0;flex:1}.name{font-size:16px;line-height:22px;font-weight:700;color:var(--rx-text-strong)}.name,.at,.st{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.at,.st{font-size:13px;line-height:18px}.st::before{content:"";display:inline-block;width:7px;height:7px;margin-right:6px;border-radius:50%;vertical-align:1px;background:var(--dot)}
.at a{color:inherit}.tags{display:flex;flex-wrap:wrap;gap:6px}
.items{display:grid;grid-template-columns:repeat(6,1fr);gap:6px}.items>a{aspect-ratio:1;border-radius:var(--rx-r1);overflow:hidden;background:var(--rx-surface-3);transition:background-color var(--rx-dur-1) var(--rx-ease)}.items>a:hover{background:var(--rx-hover)}.items>a:focus-visible{outline:2px solid var(--rx-focus);outline-offset:1px}.items img{display:block;width:100%;height:100%}
.foot{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12px}.foot>a{margin-inline-start:auto}.acts{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:8px}.dots{display:flex;gap:3px}.dots>i{width:10px;height:10px;border-radius:50%;box-shadow:inset 0 0 0 1px var(--rx-line)}
.say{display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden;margin:0;font-size:13px;line-height:1.45;overflow-wrap:break-word;white-space:pre-wrap}
.in{grid-template-columns:minmax(0,1fr)}.counts{display:flex;flex-wrap:wrap;gap:4px 12px;margin:0;padding:0;list-style:none;font-size:13px;line-height:18px;color:var(--rx-text-muted)}.counts b{color:var(--rx-text-strong)}
.shout{border:1px solid var(--rx-line);border-radius:var(--rx-r2);padding:10px 12px}.shout>.by{display:flex;justify-content:space-between;gap:12px;margin-bottom:6px;font-size:12px;line-height:16px}.by>b{min-width:0;overflow-wrap:break-word}.by>span{flex:none}`;

export function makeCard(ctx: Ctx, NATIVE: string, ours: (el: Element) => boolean, close: () => void): Card {
  const host = h("div", { id: "rx-peek", popover: "manual", style: "position:fixed;inset:auto;margin:0;padding:0;border:0;background:none;overflow:visible;color-scheme:inherit" });
  const root = mount(host, { signal: ctx.signal, css: CSS }), box = h("div"), panel = h("div", { class: "card", role: "dialog", "aria-label": "Preview" }, box);
  root.box.append(panel);
  let link: HTMLElement | null = null, stop = new AbortController(), shut = 0;

  // ── where it stands ──
  const natives = (a: Element): Box[] => {
    const at = a.getBoundingClientRect(), floats = [...document.body.children].filter((el) => el !== host && /^(?:fixed|absolute)$/.test(getComputedStyle(el).position)); // Roblox's floating layers, whatever they are called
    return [...new Set([...document.querySelectorAll(NATIVE), ...floats])].filter((el) => !ours(el) && !el.shadowRoot && !el.contains(a) && getComputedStyle(el).visibility !== "hidden").map((el) => el.getBoundingClientRect())
      .filter((r) => r.width >= 20 && r.height >= 20 && r.right > at.left - 480 && r.left < at.right + 480 && r.bottom > at.top - 480 && r.top < at.bottom + 480); // a menu far away is not in the way
  };
  const settle = () => {
    if (!link) return;
    if (!link.isConnected) return close();
    const a = link.getBoundingClientRect(), size = { w: panel.offsetWidth, h: panel.offsetHeight }, spot = placeFor(a, size, { w: document.documentElement.clientWidth, h: innerHeight }, natives(link));
    const see = spot ? "" : "hidden"; if (host.style.visibility !== see) host.style.visibility = see; // no free place: never over Roblox's Join
    if (!spot) return;
    host.style.left = `${Math.round(spot.left)}px`; host.style.top = `${Math.round(spot.top)}px`;
    panel.style.transformOrigin = `${Math.round(Math.max(0, Math.min((a.left + a.right) / 2 - spot.left, size.w)))}px ${spot.top < a.top ? "bottom" : "top"}`;
  };
  let due = 0, later = 0, last = 0;
  const soon = () => { due ||= requestAnimationFrame(() => { due = 0; last = performance.now(); settle(); }); };
  /** Roblox may open or move its card after ours. Seen at once, then ten times a second while the page keeps changing. */
  const moved = () => { const ms = last + 100 - performance.now(); if (ms <= 0) soon(); else later ||= window.setTimeout(() => { later = 0; soon(); }, ms); };
  const size = new ResizeObserver(soon), page = new MutationObserver((seen) => { if (seen.some((r) => r.target !== host)) moved(); });

  const words = (t: string) => h("p", { class: "muted" }, t);
  /** Into `el` once it has really loaded. No picture, a failure or a closed card: `el` stays empty. */
  const fill = async (life: Life, el: HTMLElement, src: Promise<string | null>) => {
    const url = await src.catch(() => null);
    if (!url || life.signal.aborted) return;
    const img = h("img", { alt: "" });
    img.addEventListener("load", () => { el.append(img); void enter(img, { from: "fade" }); }, { once: true, signal: life.signal });
    img.src = url;
  };
  const picture = (life: Life, src: Promise<string | null>, part: string, square = false) => {
    const el = mask(h("span", { class: `pic${square ? " square" : ""}` }), part);
    void fill(life, el, src);
    return el;
  };
  const more = (text: string, href: string) => button({ label: text, href, size: "s" }).el;

  // ── a player ──
  async function player(life: Life, user: number): Promise<HTMLElement> {
    const none = () => null, me = await whoIs(life).catch(none);
    const banned = lookUp(life, [user], { account: ctx.get("friends.revealBanned") || ctx.get("tags.banned") ? "one" : null }, () => {}).then(loadCache).then((c) => factsOf(c, user));
    // the name is a nicety: a slow answer never holds the card up for long
    const slow = new Promise<null>((r) => setTimeout(r, 4000, null));
    const [who, look, facts, cats, doing, says] = await Promise.all([
      Promise.race([person(life, user).catch(none), slow]), wornLook(life, user).catch(none), Promise.race([banned.catch(none), slow]),
      me ? readCats(me).catch(() => EMPTY_CATS) : EMPTY_CATS, Promise.race([presences(life, [user]).then((m) => m.get(user), none), slow]),
      ctx.page.name === "home" && ctx.get("profile.status") && ctx.get("profile.statusHome") ? Promise.race([readStatus(life, user).catch(none), slow]) : null,
    ]);
    if (!who && !look) throw new Error("nothing known");
    const url = `https://www.roblox.com/users/${user}/profile`, line = statusLine(doing ?? undefined, Date.now());
    const tags = ctx.get("tags.profile") || facts?.banned ? computeTags(facts ?? { id: user }, { now: Date.now(), cats, on: { staff: ctx.get("tags.staff"), star: ctx.get("tags.star"), banned: true, custom: ctx.get("tags.custom") && ctx.get("tags.profile"), verified: false, new: false, veteran: false, mutual: false } }) : [];
    const items = look?.assets.filter(isShowcaseAsset) ?? [], all = look?.assets.length ?? 0;
    const normal = () => thumb(life, "users/avatar-headshot", user).catch(none);
    const el = h("div", { class: "in" },
      h("div", { class: "top" }, picture(life, facts?.banned ? bannedPicture(ctx, user).then((p) => p ?? normal()) : normal(), "friends"),
        mask(h("div", { class: "who" }, tip(h("div", { class: "name" }, who?.displayName ?? `User ${user}`), "friends", who?.displayName ?? ""), who && h("div", { class: "at muted" }, `@${who.name}`),
          line.text && tip(h("div", { class: "st muted", style: `--dot:var(${DOT[line.kind]})` }, line.text), "friends", line.text)), "friends")),
      says && mask(h("p", { class: "say" }, says), "friends"),
      tags.length > 0 && h("div", { class: "tags" }, tags.map((t) => { const chip = badge(t.label, t.kind === "banned" ? { tone: "bad" } : { color: t.color }); if (t.kind === "custom") return mask(tip(chip, "friends", t.tooltip), "friends"); chip.title = t.tooltip; return chip; })),
      !look ? words("Couldn't load what they wear.") : !items.length ? words("Only the default look: no accessories or clothing.") : h("div", { class: "items" }, items.slice(0, SHOWN).map((a) => {
        const tile = h("a", { href: `https://www.roblox.com/catalog/${a.id}`, title: a.name, "aria-label": a.name });
        void fill(life, tile, thumb(life, "assets", a.id));
        return tile;
      })),
      look && h("div", { class: "foot muted" }, [look.type, many(all, "item")].filter(Boolean).join(" · "), look.colors && h("span", { class: "dots", "aria-hidden": "true" }, colorList(look.colors).map((c) => h("i", { title: c.label, style: { background: c.hex } })))));
    const acts = h("div", { class: "acts" }, more("View profile", url)), row = h("div", null, acts);
    el.append(row);
    if (ctx.get("peek.outfits")) {
      const open = button({ label: "View outfits", size: "s", onPress: () => {
        const place = h("div"), title = h("span", null, "Outfits");
        void swap(row, h("div", { class: "in" }, h("div", { class: "foot muted" }, title, more("View profile", url)), place));
        outfitsPanel(ctx, place, { life: life.signal, userId: user, prices: () => false, compact: true, onLabel: (t) => { title.textContent = t; } }).catch(() => { title.textContent = "Couldn't load the outfits."; });
      } });
      acts.append(open.el);
    }
    return el;
  }

  // ── a community ──
  async function community(life: Life, group: number): Promise<HTMLElement> {
    const g = await loadGroup(life, group);
    if (!g) throw new Error("nothing known");
    const by = h("div", { class: "at muted" }, g.owner ? "Owned by " : "Nobody owns this community");
    if (g.owner) by.append(h("a", { href: `https://www.roblox.com/users/${g.owner.id}/profile` }, g.owner.name ? `@${g.owner.name}` : `User ${g.owner.id}`));
    const who = h("div", { class: "who" }, tip(h("div", { class: "name" }, g.name), "groups", g.name), by), el = h("div", { class: "in" }, h("div", { class: "top" }, picture(life, groupIcon(life, group), "groups", true), who));

    const marks: string[] = [];
    if (g.verified) marks.push("Verified");
    if (g.locked) marks.push("Locked"); // nobody can ask either
    else if (g.publicEntry === false) marks.push("Needs a join request");
    if (marks.length) el.append(h("div", { class: "tags" }, marks.map((m) => badge(m))));

    const facts = h("ul", { class: "counts" }), made = date(g.created);
    for (const [n, word, note] of [[g.members, "member", ""], [g.visits, "visit", ", counting only the first 100 public games"]] as const) {
      if (n === null) continue; // Roblox did not say
      const exact = many(n, word);
      facts.append(tip(h("li", null, h("b", null, short(n)), ` ${exact.split(" ").pop()}`), "groups", exact + note));
    }
    if (made) facts.append(h("li", null, "Created ", h("b", null, made)));
    if (facts.childElementCount) el.append(facts);

    const say = (text: string) => h("p", { class: "say" }, text);
    if (g.description) el.append(say(g.description));
    if (g.shout) {
      const { poster, updated, body } = g.shout, day = date(updated);
      el.append(h("div", { class: "shout" }, h("div", { class: "by muted" }, h("b", null, poster ? `Shout from ${poster}` : "Shout"), day && h("span", null, day)), say(body)));
    }
    el.append(h("div", { class: "acts" }, more("View community", `https://www.roblox.com/communities/${group}`)));
    return mask(el, "groups");
  }

  const card: Card = {
    host,
    isOpen: () => !!link,
    focused: () => host.matches(":focus-within"),
    enter() { const first = [...panel.querySelectorAll<HTMLElement>("a[href],button:not(:disabled)")].find((el) => el.checkVisibility()); first?.focus({ preventScroll: true }); return !!first; },
    inNative(x, y) {
      if (!link) return false;
      for (const b of natives(link)) if (!(x < b.left || x > b.right || y < b.top || y > b.bottom)) return true;
      return false;
    },
    open(a, who) {
      stop.abort(); stop = new AbortController(); shut++;
      const life: Life = { signal: AbortSignal.any([stop.signal, ctx.signal]) };
      link = a;
      const home = a.closest("dialog[open]") ?? document.body; // behind an open window nothing can be used
      if (host.parentElement !== home) home.append(host);
      box.replaceChildren(h("div", { class: "in" }, h("div", { class: "top" }, skeleton("circle", { width: 72, height: 72 }), h("div", { class: "who" }, skeleton("text", { count: 3 }))), skeleton("box", { height: 92 })));
      panel.setAttribute("aria-label", who.kind === "player" ? "Player preview" : "Community preview");
      host.dataset["kind"] = who.kind;
      if (!host.matches(":popover-open")) host.showPopover();
      panel.hidden = false; // the last one left hidden, and a hidden card has no size to place
      settle();
      void enter(panel, { from: "scale" });
      size.observe(panel); page.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "hidden"] });
      const now = shut, show = (el: HTMLElement) => { if (now === shut && link === a) void swap(box, el, { from: "fade" }); };
      (who.kind === "player" ? player(life, who.id) : community(life, who.id)).then(show, () => { if (!life.signal.aborted) show(words(who.kind === "player" ? "Couldn't load this player." : "Couldn't load this community.")); });
    },
    close() {
      if (!link) return;
      link = null; stop.abort(); size.disconnect(); page.disconnect(); cancelAnimationFrame(due); clearTimeout(later); due = later = 0;
      const now = ++shut;
      void exit(panel, { to: "scale", remove: false }).then(() => { if (now === shut && host.matches(":popover-open")) { host.hidePopover(); box.replaceChildren(); } });
    },
    gone() { card.close(); host.remove(); },
  };
  return card;
}
