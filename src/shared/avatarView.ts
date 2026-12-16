import { h } from "./dom";
import { thumb, type AvatarAsset, type CatalogItem } from "./api";
import { classify } from "./outfitMath";

// ── Grouping ────────────────────────────────────────────────────────────────
const GROUPS: [string, number[]][] = [
  ["Accessories", [8, 41, 42, 43, 44, 45, 46, 47, 57, 58]],
  ["Clothing", [2, 11, 12]],
  ["Layered clothing", [64, 65, 66, 67, 68, 69, 70, 71, 72]],
  ["Head & face", [17, 18, 79]],
  ["Body", [27, 28, 29, 30, 31]],
  ["Animations & emotes", [48, 49, 50, 51, 52, 53, 54, 55, 56, 61, 78]],
  ["Gear", [19]],
];

export function groupAssets(assets: AvatarAsset[]): { title: string; items: AvatarAsset[] }[] {
  const out = GROUPS.map(([title, ids]) => ({ title, items: assets.filter((a) => ids.includes(a.assetType.id)) }));
  const known = new Set(GROUPS.flatMap(([, ids]) => ids));
  const rest = assets.filter((a) => !known.has(a.assetType.id));
  if (rest.length) out.push({ title: "Other", items: rest });
  return out.filter((g) => g.items.length);
}

/** Things people actually want to see at a glance (skips animations / body parts). */
export const isShowcaseAsset = (a: AvatarAsset) =>
  [8, 41, 42, 43, 44, 45, 46, 47, 57, 58, 2, 11, 12, 18, 19, 64, 65, 66, 67, 68, 69, 70, 71, 72, 79].includes(a.assetType.id);

// ── Body colours (BrickColor id → hex) ──────────────────────────────────────
const BRICK: Record<number, string> = {
  1: "#F2F3F3", 5: "#D7C59A", 9: "#E8BAC8", 18: "#CC8E69", 21: "var(--rx-neg)", 23: "#0D69AC", 24: "#F5CD30",
  26: "#1B2A35", 28: "#287F47", 37: "#4B974B", 38: "#A05F35", 101: "#DA867A", 102: "#6E99CA", 104: "#6B327C",
  105: "#E29B40", 106: "#DA8541", 107: "#008F9C", 119: "#A4BD47", 125: "#EAB892", 135: "#74869D", 141: "#27462D",
  151: "#789082", 153: "#957977", 192: "#694028", 194: "#A3A2A5", 199: "#635F62", 208: "#E5E4DF", 217: "#7C5C46",
  226: "#FDEA8D", 268: "#342B75", 1001: "#F8F8F8", 1002: "#CDCDCD", 1003: "#111111", 1004: "#FF0000", 1005: "#FFAF00",
  1006: "#B480FF", 1007: "#A34B4B", 1008: "#C1BE42", 1009: "#FFFF00", 1010: "#0000FF", 1011: "#002060", 1012: "#2154B9",
  1013: "#04AFEC", 1014: "#AA5500", 1015: "#AA00AA", 1016: "#FF66CC", 1018: "#12EED4", 1019: "#00FFFF", 1020: "#00FF00",
  1021: "#3A7D15", 1022: "#7F8E64", 1023: "#8C5B9F", 1024: "#AFDDFF", 1025: "#FFC9C9", 1026: "#B1A7FF", 1027: "#9FF3E9",
  1028: "#CCFFCC", 1029: "#FFFFCC", 1030: "#FFCC99", 1031: "#6225D1", 1032: "#FF00BF",
  // added from avatar.roblox.com/v1/avatar-rules bodyColorsPalette (2026-12-15)
  361: "#564236", 359: "#AF9483", 352: "#C7AC78", 133: "#D5733D", 1017: "#FFAF00", 334: "#F8D96D", 310: "#5B9A4C", 317: "#7C9C6B", 305: "#527CAE", 45: "#B4D2E4", 11: "#80BBDC", 321: "#A75E9B", 330: "#FF98DC", 364: "#5A4C42", 351: "#BC9B5D", 29: "#A1C48C",
};
const BODY_LABEL: Record<string, string> = {
  headColorId: "Head", torsoColorId: "Torso", rightArmColorId: "R arm", leftArmColorId: "L arm",
  rightLegColorId: "R leg", leftLegColorId: "L leg",
};

export function bodyColorRow(bodyColors: Record<string, number>): HTMLElement {
  return h("div", { class: "rx-colors" },
    Object.entries(BODY_LABEL).map(([k, label]) => {
      const id = bodyColors[k];
      return h("span", { class: "rx-swatch", title: `${label} · BrickColor ${id}`, style: { background: BRICK[id] ?? "#888" } });
    }));
}

/** Exact colours (v2/v3 avatar APIs: {headColor3: "FFCC99", ...}). */
export function bodyColorHexRow(colors: Record<string, string>): HTMLElement {
  const KEYS: [string, string][] = [["headColor3", "Head"], ["torsoColor3", "Torso"], ["rightArmColor3", "R arm"], ["leftArmColor3", "L arm"], ["rightLegColor3", "R leg"], ["leftLegColor3", "L leg"]];
  return h("div", { class: "rx-colors" }, KEYS.map(([k, label]) => {
    const hex = /^[0-9a-f]{6}$/i.test(colors[k] ?? "") ? `#${colors[k]}` : "#888";
    return h("span", { class: "rx-swatch", title: `${label} · ${hex.toUpperCase()}`, style: { background: hex } });
  }));
}

// ── Item tile ───────────────────────────────────────────────────────────────
function priceBadge(d?: CatalogItem): HTMLElement | null {
  if (!d) return null;
  const c = classify(d); // shared with the cost maths: off-sale rows with price 0 are NOT shown as Free
  if (c.kind === "limited") return h("div", { class: "rx-price rx-limited" }, "Limited", c.price ? ` · R$ ${c.price.toLocaleString()}` : "");
  if (c.kind === "free") return h("div", { class: "rx-price rx-free" }, "Free");
  if (c.kind === "onsale") return h("div", { class: "rx-price" }, `R$ ${c.price!.toLocaleString()}`);
  return h("div", { class: "rx-price rx-off" }, "Off sale");
}

export function itemTile(a: AvatarAsset, d?: CatalogItem, opts: { compact?: boolean } = {}): HTMLElement {
  const img = h("img", { class: "rx-img", alt: "", decoding: "async", loading: "lazy" });
  thumb("assets", a.id).then((u) => u && (img.src = u));
  return h("a", {
    class: "rx-tile" + (opts.compact ? " rx-compact" : ""),
    href: `https://www.roblox.com/catalog/${a.id}`, target: "_blank", rel: "noopener",
    title: `${a.name} — ${a.assetType.name}`,
  }, h("div", { class: "rx-imgwrap" }, img), h("div", { class: "rx-name" }, a.name), opts.compact ? null : priceBadge(d));
}

/** Category pills: Currently Wearing and Inventory on profiles. Scoped by id so Roblox's own button styles never win. */
export const CATS_CSS = `
:is(#rx-pinv,#rx-wear) .rx-cats{display:flex;flex-wrap:wrap;gap:6px}
:is(#rx-pinv,#rx-wear) .rx-cats button{height:30px;padding:0 12px;border-radius:var(--rx-pill);border:1px solid var(--rx-line);background:var(--rx-surface-1);color:var(--rx-text);font:600 13px/1 var(--rx-font);cursor:pointer}
:is(#rx-pinv,#rx-wear) .rx-cats button:hover{border-color:var(--rx-line-strong)}
:is(#rx-pinv,#rx-wear) .rx-cats button[aria-pressed="true"]{background:var(--rx-primary);color:var(--rx-on-primary);border-color:transparent}
`;

export const AVATAR_CSS = `
.rx-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:10px}
.rx-grid.rx-small{grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:6px}
.rx-tile{display:block;text-decoration:none!important;color:inherit!important;min-width:0}
.rx-imgwrap{aspect-ratio:1;background:var(--rx-surface-3);border-radius:var(--rx-r3);overflow:hidden;position:relative}
.rx-img{width:100%;height:100%;object-fit:cover;display:block}
.rx-name{font-size:12px;line-height:1.25;margin-top:4px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}
.rx-compact .rx-name{display:none}
.rx-price{font-size:12px;color:var(--rx-text-muted);margin-top:1px}
.rx-limited{opacity:1;color:var(--rx-emph);font-weight:600}
.rx-free{color:var(--rx-pos);opacity:1}
.rx-colors{display:flex;gap:5px;align-items:center}
.rx-swatch{width:18px;height:18px;border-radius:50%;border:1px solid rgba(128,128,128,.5);display:inline-block}
.rx-chip{display:inline-block;font-size:12px;font-weight:600;padding:2px 8px;border-radius:999px;background:var(--rx-surface-3);color:var(--rx-text)}
.rx-tile:hover .rx-imgwrap{outline:2px solid var(--rx-emph)}
`;
