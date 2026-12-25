// Somebody's inventory in one row like Currently Wearing above it: seven categories, 25 items at a time, more as you go right. Read only. Category idea from BTRoblox;
// code, look and icons are ROXTRA's own.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { afterLoad } from "../../core/loaded";
import { box } from "./inventoryBox.shared";
import { mount } from "../../ui";
import { failed } from "../../ui/flow.shared";
import { denied, enter, oops, pageCss } from "./page.shared";
import { openCopy } from "./public";
import { askOffers, itemCard, showPrices, type Cards } from "./cards.shared";
import { categories, enterAll, sideways } from "./row.shared";
import { id, obj, rows, text } from "./parse.shared";

export const feature: Feature = { on: "profile.inventory", pages: ["profile"], when: { near: "#rx-pinv-body" } };

const TYPES = {
  "Accessories": "Hat,HairAccessory,FaceAccessory,NeckAccessory,ShoulderAccessory,FrontAccessory,BackAccessory,WaistAccessory",
  "Clothing": "Shirt,Pants,TShirt,TShirtAccessory,ShirtAccessory,PantsAccessory,JacketAccessory,SweaterAccessory,ShortsAccessory,DressSkirtAccessory,LeftShoeAccessory,RightShoeAccessory",
  "Heads and body": "Face,Head,DynamicHead,Torso,LeftArm,RightArm,LeftLeg,RightLeg,EyebrowAccessory,EyelashAccessory,MoodAnimation",
  "Emotes": "EmoteAnimation", "Gear": "Gear", "Places": "Place", "Creations": "Model,Decal,Audio,MeshPart,Plugin,Animation,Video",
} as const;
type Name = keyof typeof TYPES;
const OUTFITS = "Outfits";
type Item = { id: number; name: string; type: string };
export const parsePage = (v: unknown): { items: Item[]; next: string } => ({
  items: [...new Map(rows(v).flatMap((r): [number, Item][] => { const n = id(r["assetId"]); return n ? [[n, { id: n, name: text(r["name"] ?? r["assetName"], 120) || `Item ${n}`, type: text(r["assetType"], 40) }]] : []; })).values()],
  next: text(obj(v)?.["nextPageCursor"], 1000),
});
export const link = (i: Item): string => i.type === "Place" ? `https://www.roblox.com/games/${i.id}` : (TYPES.Creations.split(",") as string[]).includes(i.type) ? `https://create.roblox.com/store/asset/${i.id}` : `https://www.roblox.com/catalog/${i.id}`;

const CSS = `
#rx-pinv{scroll-margin-top:calc(var(--rx-top) + 32px)}
#rx-pinv .rx-pi-list{min-height:240px;transition:opacity var(--rx-dur-2) var(--rx-ease)}#rx-pinv .rx-pi-list[aria-busy=true]{opacity:.5}#rx-pinv .rx-pi-list[hidden]{display:none}
#rx-pinv .rx-pi-grey .thumbnail-2d-container{border-radius:var(--rx-r2);background:var(--rx-surface-3)}
#rx-pinv .rx-pi-msg{padding:32px 8px;text-align:center;color:var(--rx-text-muted)}#rx-pinv .rx-wr-row>.rx-pi-lost{flex-basis:100%}`;

/** A link leads here: the section stays at the top while the page above it still grows, until the person moves, or 12 s after the page has loaded. */
const stay = (ctx: Ctx, el: HTMLElement): void => {
  const grow = new ResizeObserver(() => el.scrollIntoView({ block: "start", behavior: "instant" })), end = () => grow.disconnect();
  for (const x of [document.body, el.parentElement]) if (x) grow.observe(x);
  for (const type of ["wheel", "touchstart", "pointerdown", "keydown"] as const) ctx.on(window, type, end, { capture: true, passive: true });
  afterLoad(ctx, 12_000, end); ctx.undo(end);
};

export const start: Start = (ctx) => {
  const host = ctx.hit as HTMLElement, uid = ctx.page.id;
  if (!uid) return;
  pageCss(CSS);
  const names = Object.keys(TYPES) as Name[];
  let tab: Name = names[0]!, closed = false, turn = 0;
  const list = h("div", { class: "rx-pi-list" });
  const say = (t: string) => { const el = h("div", { class: "rx-pi-msg", role: "status" }, t); list.replaceChildren(el); void enter(el, { from: "fade" }); };
  const lost = (e: unknown, again: () => void) => { const at = h("div", { class: "rx-pi-lost" }); mount(at, { signal: ctx.signal }).box.append(failed("Couldn't load this list.", e, again)); return at; };

  /** A new row for the chosen category. The old one stays, dimmed, until its first items are here: nothing jumps. */
  const show = async (): Promise<void> => {
    const my = ++turn, name = tab, sold = name !== "Places" && name !== "Creations", cards: Cards = new Map(), row = h("div"); // what is not sold in the Marketplace has no price line
    let next: string | null = "", busy = false;
    // grey cards stand at the end while there is more, so the arrow stays too
    const grey = Array.from({ length: 6 }, () => h("div", { class: "item-card rx-pi-grey", "aria-hidden": "true" }, h("span", { class: "thumbnail-2d-container" })));
    const more = async (): Promise<void> => {
      if (busy || next === null || my !== turn) return;
      busy = true;
      try {
        const at: string = next, r = await read(ctx, `https://inventory.roblox.com/v2/users/${uid}/inventory?assetTypes=${TYPES[name]}&limit=25&sortOrder=Desc${at && `&cursor=${encodeURIComponent(at)}`}`, { retry: false, parse: parsePage });
        if (my !== turn) return;
        next = r.next && r.next !== at ? r.next : null;
        const fresh: Cards = new Map(r.items.filter((i) => !cards.has(i.id)).map((i) => { const el = itemCard(ctx, i, i.name, link(i)); el.classList.add("rx-pi-card"); el.dataset["assetType"] = i.type; return [i.id, el]; })); // both for the moving preview (catalog-buying)
        for (const [n, el] of fresh) cards.set(n, el);
        for (const el of row.querySelectorAll(".rx-pi-lost")) el.remove();
        row.append(...fresh.values(), ...(next === null ? [] : grey));
        if (next === null) for (const el of grey) el.remove();
        if (!at) { list.replaceChildren(side.el); enterAll([...fresh.values()]); }
        if (next === null && !cards.size) say(`No ${name.toLowerCase()} to show.`);
        if (sold && fresh.size) void ctx.again(async () => { const on = ctx.get("profile.prices"); showPrices(fresh, on ? await askOffers(ctx, [...fresh.keys()]) : null); });
      } catch (e) {
        if (my !== turn || ctx.signal.aborted) return;
        if (denied(e)) { closed = true; return void show(); }
        for (const el of grey) el.remove();
        const again = () => { row.querySelector(".rx-pi-lost")?.replaceWith(...grey); busy = false; void more(); };
        if (cards.size) row.append(lost(e, again)); else list.replaceChildren(lost(e, () => void show()));
        side.look(); list.removeAttribute("aria-busy");
        return; // still busy: only "Try again" asks again
      }
      busy = false; list.removeAttribute("aria-busy");
      side.look();
    };
    const side = sideways(row, { ahead: 4, end: () => void more() });
    if (closed) { list.removeAttribute("aria-busy"); return say("Their inventory is private."); } // the list this turn replaces no longer does it
    row.append(...grey);
    if (list.childNodes.length) list.setAttribute("aria-busy", "true"); else list.append(side.el);
    await more();
  };
  // the avatar area draws the outfits; its part loads when somebody opens that tab
  const outfits = h("div", { hidden: true, style: { minHeight: "240px" } });
  let panel: Promise<{ open(outfitId: number): void }> | null = null;
  const openOutfits = async (one: number | null = null): Promise<void> => {
    turn++; list.hidden = true; outfits.hidden = false;
    panel ??= import("../avatar/public").then((m) => m.outfitsPanel(ctx, outfits, { userId: uid, prices: () => ctx.get("profile.prices"), onLabel: (t) => bar.rename(OUTFITS, t),
      ...(ctx.get("profile.copyOutfit") ? { onCopy: (outfit: number) => void openCopy(ctx, { uid, outfit }).catch(oops) } : {}) }));
    try { const p = await panel; if (one) p.open(one); } catch (e) { panel = null; if (!ctx.signal.aborted) outfits.replaceChildren(lost(e, () => { outfits.replaceChildren(); void openOutfits(one); })); }
  };
  const first = box.link;
  if (first) stay(ctx, host.parentElement ?? host);
  const bar = categories<Name | typeof OUTFITS>("Inventory category", [...names, OUTFITS], first ? OUTFITS : tab, (n) => {
    if (n === OUTFITS) return void openOutfits();
    outfits.hidden = true; list.hidden = false;
    tab = n; void show();
  });
  ctx.watch(["profile.prices"], () => { if (turn && !list.hidden) void show(); });
  const all = h("div", null, bar.el, list, outfits);
  host.append(all); host.style.minHeight = "0";
  void enter(all, { from: "fade" });
  box.fold = (open) => { host.hidden = !open; if (open) void enter(host, { from: "up" }); };
  ctx.undo(() => { box.fold = null; });
  // a failed or refused check is not "private": the list itself says so
  void read(ctx, `https://inventory.roblox.com/v1/users/${uid}/can-view-inventory`, { maxAge: 300_000, retry: false, parse: (r) => obj(r)?.["canView"] === false }).catch(() => false).then((no) => { if (ctx.signal.aborted) return; closed = no; if (turn && (list.hidden || !no)) return; /* somebody chose a tab before this answer */ void (first && !turn ? openOutfits(first.outfit) : show()); });
};
