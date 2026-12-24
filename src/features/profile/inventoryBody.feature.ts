// Somebody's inventory: seven categories, 25 items a page. Read only. Category idea from BTRoblox; code, look and icons are ROXTRA's own.
import { h, type Ctx, type Feature, type Start } from "../../core";
import { read } from "../../core/net";
import { afterLoad } from "../../core/loaded";
import { thumb } from "../../core/lookups";
import { box } from "./inventoryBox.shared";
import { mount } from "../../ui";
import { failed, skeleton } from "../../ui/flow.shared";
import { denied, enter, oops, pageCss, real } from "./page.shared";
import { openCopy } from "./public";
import { categories, enterAll, picture } from "./row.shared";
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
#rx-pinv .rx-pi-grid{display:grid;grid-template-columns:repeat(auto-fill,152px);gap:12px;min-height:300px;margin-top:12px;align-content:start;transition:opacity var(--rx-dur-2) var(--rx-ease)}
#rx-pinv .rx-pi-grid[aria-busy=true]{opacity:.5}
#rx-pinv .rx-pi-card{display:flex;flex-direction:column;gap:6px;min-width:0;color:var(--rx-text);text-decoration:none}
#rx-pinv .rx-pi-pic{aspect-ratio:1;border-radius:var(--rx-r2);background:var(--rx-surface-3);overflow:hidden}
#rx-pinv .rx-pi-pic img{width:100%;height:100%;object-fit:contain;transition:scale var(--rx-dur-2) var(--rx-ease)}#rx-pinv .rx-pi-card:hover img{scale:1.04}#rx-pinv .rx-pi-pic img:not([src]){visibility:hidden}
#rx-pinv .rx-pi-name{font:400 14px/20px var(--rx-font);color:var(--rx-text-strong);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#rx-pinv .rx-pi-card:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px;border-radius:var(--rx-r2)}
#rx-pinv .rx-pi-kit{grid-column:1/-1}#rx-pinv .rx-pi-msg{grid-column:1/-1;padding:32px 8px;text-align:center;color:var(--rx-text-muted)}
#rx-pinv .rx-pi-foot{display:flex;align-items:center;justify-content:center;gap:12px;margin-top:12px}#rx-pinv :is(.rx-pi-foot,.rx-pi-grid)[hidden]{display:none}
#rx-pinv .rx-pi-foot button{height:32px;padding:0 12px;border:0;border-radius:var(--rx-r2);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 13px/1 var(--rx-font);cursor:pointer;transition:background-color var(--rx-dur-1) var(--rx-ease),opacity var(--rx-dur-1) var(--rx-ease)}
#rx-pinv .rx-pi-foot button:hover{background:var(--rx-press)}#rx-pinv .rx-pi-foot button:disabled{opacity:.45;cursor:default}#rx-pinv .rx-pi-foot button:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}
#rx-pinv .rx-pi-pager{min-width:60px;text-align:center;color:var(--rx-text-muted);font:400 13px/18px var(--rx-font)}`;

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
  let tab: Name = names[0]!, page = 0, cursors = [""], closed = false, turn = 0;
  const grid = h("div", { class: "rx-pi-grid" }), pager = h("span", { class: "rx-pi-pager", role: "status" });
  const step = (label: string, by: 1 | -1) => { const b = h("button", { type: "button", disabled: true, "aria-label": `${label} page` }, label); b.addEventListener("click", (e) => { if (real(e)) { page += by; void show(); } }); return b; };
  const prev = step("Previous", -1), next = step("Next", 1), foot = h("div", { class: "rx-pi-foot" }, prev, pager, next);
  const say = (t: string) => { const el = h("div", { class: "rx-pi-msg", role: "status" }, t); grid.replaceChildren(el); void enter(el, { from: "fade" }); };

  const kit = (el: HTMLElement) => { const at = h("div", { class: "rx-pi-kit" }); mount(at, { signal: ctx.signal, css: ".k-sk{grid-template-columns:repeat(auto-fill,152px);gap:12px}" }).box.append(el); return at; };
  const grey = () => kit(skeleton("box", { count: 10, height: 178 }));
  const lost = (e: unknown, again: () => void) => kit(failed("Couldn't load this list.", e, again));

  const show = async (): Promise<void> => {
    const my = ++turn, at = cursors[page] ?? "";
    foot.hidden = closed;
    if (closed) { grid.removeAttribute("aria-busy"); return say("Their inventory is private."); } // the list this turn replaces no longer does it
    prev.disabled = next.disabled = true;
    grid.setAttribute("aria-busy", "true"); // the old page stays, dimmed, until the new one is here: nothing jumps
    if (!grid.childNodes.length) grid.append(grey());
    try {
      const r = await read(ctx, `https://inventory.roblox.com/v2/users/${uid}/inventory?assetTypes=${TYPES[tab]}&limit=25&sortOrder=Desc${at && `&cursor=${encodeURIComponent(at)}`}`, { retry: false, parse: parsePage });
      if (my !== turn) return;
      cursors[page + 1] = r.next; pager.textContent = `Page ${page + 1}`;
      prev.disabled = !page; next.disabled = !r.next;
      if (!r.items.length) say(page ? "No more items." : `No ${tab.toLowerCase()} to show.`);
      else {
        const cards = r.items.map((i) => h("a", { class: "rx-pi-card", href: link(i), title: i.name, "data-asset-type": i.type }, h("div", { class: "rx-pi-pic" }, picture(thumb(ctx, "assets", i.id))), h("div", { class: "rx-pi-name" }, i.name)));
        grid.replaceChildren(...cards); enterAll(cards);
      }
    } catch (e) {
      if (my !== turn || ctx.signal.aborted) return;
      if (denied(e)) { closed = true; return void show(); }
      prev.disabled = !page; next.disabled = !cursors[page + 1];
      grid.replaceChildren(lost(e, () => void show()));
    }
    grid.removeAttribute("aria-busy");
  };
  // the avatar area draws the outfits; its part loads when somebody opens that tab
  const outfits = h("div", { hidden: true, style: { marginTop: "12px", minHeight: "300px" } });
  let panel: Promise<{ open(outfitId: number): void }> | null = null;
  const openOutfits = async (one: number | null = null): Promise<void> => {
    turn++; grid.hidden = foot.hidden = true; outfits.hidden = false;
    panel ??= import("../avatar/public").then((m) => m.outfitsPanel(ctx, outfits, { userId: uid, prices: () => ctx.get("profile.prices"), onLabel: (t) => bar.rename(OUTFITS, t),
      ...(ctx.get("profile.copyOutfit") ? { onCopy: (outfit: number) => void openCopy(ctx, { uid, outfit }).catch(oops) } : {}) }));
    try { const p = await panel; if (one) p.open(one); } catch (e) { panel = null; if (!ctx.signal.aborted) outfits.replaceChildren(lost(e, () => { outfits.replaceChildren(); void openOutfits(one); })); }
  };
  const first = box.link;
  if (first) stay(ctx, host.parentElement ?? host);
  const bar = categories<Name | typeof OUTFITS>("Inventory category", [...names, OUTFITS], first ? OUTFITS : tab, (n) => {
    if (n === OUTFITS) return void openOutfits();
    outfits.hidden = true; grid.hidden = false;
    tab = n; page = 0; cursors = [""]; void show();
  });
  const all = h("div", null, bar.el, grid, foot, outfits);
  host.append(all); host.style.minHeight = "0";
  void enter(all, { from: "fade" });
  box.fold = (open) => { host.hidden = !open; if (open) void enter(host, { from: "up" }); };
  ctx.undo(() => { box.fold = null; });
  grid.append(grey()); // until the check has answered
  // a failed or refused check is not "private": the list itself says so
  void read(ctx, `https://inventory.roblox.com/v1/users/${uid}/can-view-inventory`, { maxAge: 300_000, retry: false, parse: (r) => obj(r)?.["canView"] === false }).catch(() => false).then((no) => { if (ctx.signal.aborted) return; closed = no; if (turn && (grid.hidden || !no)) return; /* somebody chose a tab before this answer */ void (first && !turn ? openOutfits(first.outfit) : show()); });
};
