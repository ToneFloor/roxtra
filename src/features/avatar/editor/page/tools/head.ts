// Dynamic heads: does the face move, and which shape does the head have.
import { h } from "../../../../../core";
import { item as itemRow, rows, text } from "../../../../../core/lookups";
import { emptyState, skeleton } from "../../../../../ui/flow.shared";
import { toggle } from "../../../../../ui/forms.shared";
import { read, sleep, type Life } from "../../../net";
import type { Meta } from "../../../look/types";
import { failed, noPicture } from "../../../view.shared";
import type { Screen } from "../app";
import { cardEl } from "../cards";
import { DYNAMIC_HEAD } from "../state";

const shapes = (life: Life): Promise<string[]> => read(life, "https://avatar.roblox.com/v1/avatar-inventory?sortOption=1&itemCategories[0].ItemSubType=1&itemCategories[0].ItemType=headshape", { private: true, maxAge: 300_000, parse: (raw) => rows(raw, "avatarInventoryItems").flatMap((r) => { const s = text(r["headShape"], 60); return s ? [s] : []; }) });
/** The classic shapes a dynamic head can take. Roblox saves these very words. */
const HEAD_SHAPES = ["RobloxClassic", "Blockhead", "Cheeks", "Chiseled", "CoolThing", "EraserHead", "FatHead", "FlatTop", "GoldenKorbloxGeneral", "GoldenMrRobot", "KnightOfChivalry", "KnightOfCourage", "ManHead", "MercilessNinja", "Narrow", "Paragon", "Peabrain", "Perfection", "Roll", "Roundy", "RoxBox", "TheEngineer", "Trim", "WomanHead"];
const spaced = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2");
export const screen: Screen = (e, ctx) => {
  const { store } = e, el = h("div", { class: "form", style: { maxWidth: "none" } }), head = () => store.look.assets.find((a) => a.assetType.id === DYNAMIC_HEAD);
  let id = 0;
  const meta = (change: Meta) => { const a = head(); if (!a) return; const m: Meta = { version: 1, ...a.meta, ...change }; for (const k of Object.keys(m)) if (m[k] === undefined) delete m[k]; store.edit({ assets: store.look.assets.map((x) => x === a ? { ...a, meta: m } : x) }); };
  let marks: (() => void) = () => {};
  function draw(): void {
    const a = head();
    if (a?.id === id && el.childNodes.length) return marks();
    id = a?.id ?? 0;
    if (!a) { el.replaceChildren(emptyState({ title: "You wear a classic head", text: "Only dynamic heads can be changed here. Put one on from \"Dynamic heads\"." })); return; }
    const face = toggle({ label: "The face moves", checked: a.meta?.["staticFacialAnimation"] !== true, onChange: (on) => meta({ staticFacialAnimation: !on }) }), box = h("div", null, skeleton("box", { height: 160 }));
    marks = () => face.set({ checked: head()?.meta?.["staticFacialAnimation"] !== true });
    el.replaceChildren(face.el, h("section", null, h("h3", null, "Head shape"), box));
    const load = () => Promise.all([itemRow(ctx, `Asset:${a.id}`), shapes(ctx)]).then(([row, mine]) => {
      if (ctx.signal.aborted || head()?.id !== a.id) return;
      if (row?.["supportsHeadShapes"] !== true) { box.replaceChildren(h("p", { class: "muted" }, "This head has only one shape.")); return; }
      const all: [string | undefined, string, string][] = [[undefined, "As it is", ""], ...mine.map((s): [string, string, string] => [s, spaced(s), "Yours"]), ...HEAD_SHAPES.filter((s) => !mine.includes(s)).map((s): [string, string, string] => [s, spaced(s), "Not yours"])];
      const pics = shapePictures(a.id, all.map(([v]) => v)), cards = all.map(([v, name, line], i) => ({ v, el: cardEl(e, { name, line, pic: pics[i]!, press: () => meta({ headShape: head()?.meta?.["headShape"] === v ? undefined : v }) }) }));
      const paint = () => { const now = head()?.meta?.["headShape"]; for (const c of cards) { c.el.classList.toggle("on", (now || undefined) === c.v); c.el.querySelector("button")!.setAttribute("aria-pressed", String((now || undefined) === c.v)); } };
      const before = marks; marks = () => { before(); paint(); };
      box.replaceChildren(h("div", { class: "items" }, cards.map((c) => c.el))); paint();
    }, (x: unknown) => { if (!ctx.signal.aborted) box.replaceChildren(failed("Couldn't load the head shapes.", x, () => { box.replaceChildren(skeleton("box", { height: 160 })); void load(); })); });
    void load();
  }
  /** The pictures of all shapes, asked for together. Roblox draws them on demand, so what is still "Pending" is asked for again, as long as the core's thumb does. */
  const shapePictures = (n: number, all: readonly (string | undefined)[]): HTMLElement[] => {
    const imgs = all.map(() => h("img", { alt: "" })), boxes = imgs.map((img) => h("span", { class: "pic" }, img));
    for (const img of imgs) img.addEventListener("load", () => img.classList.add("on"), { once: true });
    let left = [...all.keys()];
    const load = async () => {
      for (const ms of [0, 900, 900, 900, 5000, 15_000]) {
        if (!left.length) return;
        if (ms) await sleep(ctx, ms);
        if (head()?.id !== n) return; // another head is on, with pictures of its own
        const got = new Map((await read(ctx, "https://thumbnails.roblox.com/v1/batch", { body: left.map((x) => ({ requestId: `s${x}`, type: "Asset", targetId: n, size: "150x150", format: "webp", ...(all[x] ? { headShape: all[x] } : {}) })), maxAge: ms ? 0 : 600_000, parse: rows })).map((r) => [r["requestId"], r]));
        left = left.filter((x) => { const r = got.get(`s${x}`), u = r?.["imageUrl"], s = r?.["state"]; if (typeof u === "string" && u) { imgs[x]!.src = u; return false; } if (!r || s === "Pending" || s === "TemporarilyUnavailable") return true; noPicture(boxes[x]!); return false; });
      }
      for (const x of left) noPicture(boxes[x]!);
    };
    void ctx.again(load);
    return boxes;
  };
  store.on(draw, ctx.signal);
  draw();
  return el;
};
