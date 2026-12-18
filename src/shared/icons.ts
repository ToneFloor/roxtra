// ROXTRA icon set: one line style for every icon the extension draws (24 px grid, 2 px stroke, round caps and joins,
// currentColor), the ROXTRA mark, and the empty-state pictures. Built with DOM APIs only (createElementNS, no innerHTML).
// src/assets/icons.svg, src/assets/empty-*.svg are written from this file by scripts/icons.mjs (`node scripts/icons.mjs`),
// and test/unit/icons.test.mjs fails if they drift. src/assets/logo.svg is hand-written; the same test checks LOGO below
// and the copies inlined in the extension pages against it.

const NS = "http://www.w3.org/2000/svg";
const n = (v: number) => String(Math.round(v * 100) / 100);
/** Circle as a path (so every icon is a list of `d` strings). */
const c = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0`;
/** Rounded rectangle as a path. */
const rr = (x: number, y: number, w: number, hh: number, r: number) =>
  `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}a${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(r)}v${n(hh - 2 * r)}a${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${n(r)}h${n(-(w - 2 * r))}a${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${n(-r)}v${n(-(hh - 2 * r))}a${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(-r)}z`;

const STAR = "M12 3.6l2.6 5.2 5.8.9-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.9z";
const BOOKMARK = "M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z";
const HEART = "M12 20s-7.5-4.4-7.5-10A4.25 4.25 0 0 1 12 7.3 4.25 4.25 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z";

/** 24x24 line icons. Each entry is one or more path `d` strings. */
export const ICONS = {
  // actions
  close: ["M6.5 6.5l11 11M17.5 6.5l-11 11"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  plus: ["M12 5v14M5 12h14"],
  external: ["M14 4h6v6M20 4l-9 9", "M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"],
  "chevron-up": ["M6 15l6-6 6 6"],
  "chevron-down": ["M6 9l6 6 6-6"],
  "chevron-right": ["M9 6l6 6-6 6"],
  "arrow-up": ["M12 19V5M6 11l6-6 6 6"],
  "arrow-down": ["M12 5v14M6 13l6 6 6-6"],
  "arrow-left": ["M19 12H5M11 6l-6 6 6 6"],
  "arrow-right": ["M5 12h14M13 6l6 6-6 6"],
  star: [STAR],
  "star-filled": [STAR],
  bookmark: [BOOKMARK],
  "bookmark-filled": [BOOKMARK],
  "list-plus": ["M3 6h13M3 12h8M3 18h13M18 9v6M15 12h6"],
  heart: [HEART],
  "heart-filled": [HEART],
  tag: ["M3.5 12.3V4.5a1 1 0 0 1 1-1h7.8l8.2 8.2a1.4 1.4 0 0 1 0 2l-6.6 6.6a1.4 1.4 0 0 1-2 0z", c(8.2, 8.2, 1.4)],
  lock: [rr(5, 11, 14, 10, 2), "M8 11V8a4 4 0 0 1 8 0v3M12 15v2"],
  history: ["M4 12a8 8 0 1 0 2.35-5.65L4 8.7", "M4 4.5v4.2h4.2", "M12 8v4l3 2"],
  layout: [rr(3, 4, 18, 16, 2), "M9 4v16M9 11h12"],
  hash: ["M10 4L8 20M16 4l-2 16M4.5 9h15M4 15h15"],
  doc: ["M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z", "M14 3v5h5M9 13h6M9 17h4"],
  post: ["M5 4.5h14a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2h-7l-5 4v-4H5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z", "M8 9h8M8 12.5h5"],
  command: ["M5 7l5 5-5 5M13 17h6"],
  verified: ["M12 2.8l2.4 1.8 3 .1.9 2.8 2.4 1.8-.9 2.7.9 2.8-2.4 1.8-.9 2.8-3 .1L12 21.2l-2.4-1.8-3-.1-.9-2.8-2.4-1.8.9-2.8-.9-2.7 2.4-1.8.9-2.8 3-.1z", "M8.5 12.2l2.3 2.3 4.7-4.8"],
  location: ["M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z", c(12, 10, 2.4)],
  // settings groups (sidebar, group headers)
  avatar: [c(12, 8, 4), "M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"],
  games: [rr(2, 7, 20, 11, 5), "M7 10.5v4M5 12.5h4", c(15.5, 11.5, .6), c(18, 14, .6)],
  items: ["M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z", "M4 7.5l8 4.5 8-4.5M12 12v9"],
  plusmember: [c(12, 12, 9), "M12 8v8M8 12h8"],
  trading: ["M4 8h14l-3-3M20 16H6l3 3"],
  spending: [c(12, 12, 9), "M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1.1 0-2-.5-2.5-1.5M12 6v2M12 16v2"],
  friends: [c(9, 8, 3.5), "M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6", c(17.5, 9, 2.5), "M18 14.2c2.2.3 3.5 2 3.5 4.3"],
  bell: ["M6 17v-6a6 6 0 1 1 12 0v6l1.5 2h-15L6 17z", "M10 21h4"],
  home: ["M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6"],
  groups: [c(12, 7, 3), c(5.5, 10, 2.3), c(18.5, 10, 2.3), "M7 20c0-3 2.2-5 5-5s5 2 5 5M1.5 18c0-2.2 1.7-3.8 4-3.8M22.5 18c0-2.2-1.7-3.8-4-3.8"],
  profile: [rr(3, 5, 18, 14, 2.5), c(9, 11, 2), "M6 16.5c.5-1.5 1.7-2.2 3-2.2s2.5.7 3 2.2M14.5 10h4M14.5 13.5h3"],
  search: [c(11, 11, 6.5), "M16 16l5 5"],
  palette: ["M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.4-1.2-1.6-1.2-2.8 0-1 .8-1.7 1.8-1.7H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3z", c(8, 11, .6), c(12, 7.5, .6), c(16, 10, .6)],
  bolt: ["M13 2L4 14h7l-1 8 9-12h-7l1-8z"],
  trash: ["M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"],
  shield: ["M12 3l8 3v6c0 4.5-3.2 8.2-8 9-4.8-.8-8-4.5-8-9V6l8-3z", "M9 12l2 2 4-4"],
  accounts: [c(9, 8, 3.5), "M2.5 20c0-3.6 2.9-6 6.5-6 1.6 0 3 .5 4.1 1.3", "M15 13h6M19 11l2 2-2 2", "M21 18.5h-6M17 16.5l-2 2 2 2"],
  sliders: ["M4 7h10M18 7h2M4 17h2M10 17h10", c(16, 7, 2), c(8, 17, 2)],
  info: [c(12, 12, 9), "M12 11v6M12 7.5v.5"],
  warn: ["M12 3l10 18H2L12 3z", "M12 10v5M12 18v.5"],
  clock: [c(12, 12, 9), "M12 7v5l3 2"],
  // game tile hover buttons (content/tileButtons.ts)
  play: ["M8.5 5.8v12.4a.8.8 0 0 0 1.2.7l9.6-6.2a.8.8 0 0 0 0-1.4L9.7 5.1a.8.8 0 0 0-1.2.7z"],
  dice: [rr(4, 4, 16, 16, 3.5), c(8.6, 8.6, .7), c(12, 12, .7), c(15.4, 15.4, .7)],
} as const;
export type IconName = keyof typeof ICONS;
const FILLED: ReadonlySet<string> = new Set(["star-filled", "bookmark-filled", "heart-filled", "play"]);

/** Settings group -> icon (sidebar, group headers, About). */
export const GROUP_ICON: Record<string, IconName> = {
  Avatar: "avatar", Games: "games", Items: "items", "Roblox Plus": "plusmember", Trading: "trading", Spending: "spending", Friends: "friends",
  Notifications: "bell", Home: "home", Groups: "groups", Profiles: "profile", Search: "search", Appearance: "palette", Layout: "layout",
  Performance: "bolt", Cleanup: "trash", Privacy: "shield", Accounts: "accounts", Advanced: "sliders", About: "info",
};

const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};

/**
 * An inline line icon. Decorative by default (aria-hidden): the button or link around it keeps its own accessible name.
 * Pass `label` only when the icon is the whole content and nothing else names it (it then becomes role=img).
 */
export function icon(name: IconName, size = 16, opts: { cls?: string; label?: string } = {}): SVGSVGElement {
  const filled = FILLED.has(name);
  const s = el("svg", {
    viewBox: "0 0 24 24", width: String(size), height: String(size), fill: filled ? "currentColor" : "none", stroke: "currentColor",
    "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", focusable: "false", "data-icon": name,
  });
  s.style.flex = "none";
  s.style.verticalAlign = "-0.15em";
  if (opts.cls) s.setAttribute("class", opts.cls);
  if (opts.label) { s.setAttribute("role", "img"); s.setAttribute("aria-label", opts.label); } else s.setAttribute("aria-hidden", "true");
  for (const d of ICONS[name]) s.append(el("path", { d }));
  return s;
}

// ───────── the ROXTRA mark ─────────
// A brand-red tile tilted 10 degrees carrying six white bricks stacked as a pyramid: building blocks, with a nod to the
// tilt of Roblox's own mark (no hole, different shape, so no implied affiliation). Mirrors src/assets/logo.svg.
export const LOGO = {
  tile: { x: 7, y: 7, w: 50, h: 50, r: 12, rotate: -10 },
  bricks: [[27, 15], [21, 27], [33, 27], [15, 39], [27, 39], [39, 39]] as [number, number][],
  brick: 10,
} as const;
/** Below 48 px: the upright variant of src/assets/logo-16.svg (every edge on a 4-unit grid, so small sizes stay sharp). */
export const LOGO_SMALL = { r: 14, bricks: [[24, 8], [16, 24], [32, 24], [8, 40], [24, 40], [40, 40]] as [number, number][], brick: 12 } as const;

/** The mark as inline SVG: tile in --rx-brand, bricks in --rx-on-brand (so it follows the light/dark brand tones). */
export function logoMark(size = 32, cls = ""): SVGSVGElement {
  const s = el("svg", { viewBox: "0 0 64 64", width: String(size), height: String(size), role: "img", "aria-label": "Roxtra", focusable: "false" });
  if (cls) s.setAttribute("class", cls);
  s.style.flex = "none";
  const small = size < 48, t = LOGO.tile;
  s.append(small
    ? el("rect", { x: "0", y: "0", width: "64", height: "64", rx: String(LOGO_SMALL.r), style: "fill:var(--rx-brand,#c8161d);stroke:none" })
    : el("rect", { x: String(t.x), y: String(t.y), width: String(t.w), height: String(t.h), rx: String(t.r), transform: `rotate(${t.rotate} 32 32)`, style: "fill:var(--rx-brand,#c8161d);stroke:none" }));
  const b = small ? LOGO_SMALL : LOGO;
  for (const [x, y] of b.bricks) s.append(el("rect", { x: String(x), y: String(y), width: String(b.brick), height: String(b.brick), style: "fill:var(--rx-on-brand,#fff);stroke:none" }));
  return s;
}

// ───────── empty states ─────────
// 96x64 line pictures in the icon style (2 px stroke, round), currentColor at reduced opacity, one accent in the brand red.
export const EMPTY = {
  trades: {
    base: [rr(12, 12, 28, 38, 4), rr(18, 18, 16, 16, 3), "M18 40h12M18 45h8", rr(56, 12, 28, 38, 4), rr(62, 18, 16, 16, 3), "M62 40h12M62 45h8"],
    accent: ["M43 26h10M50 23l3 3-3 3", "M53 37H43M46 34l-3 3 3 3"],
  },
  outfits: {
    base: ["M44 14a4 4 0 1 1 4 4v5", "M48 23L17 43.5a3 3 0 0 0 1.6 5.5h58.8a3 3 0 0 0 1.6-5.5L48 23z"],
    accent: [c(76, 16, 7), "M71 21l10-10"],
  },
  private: {
    base: [rr(10, 22, 42, 32, 4), "M10 32h42M25 39h12"],
    accent: [rr(56, 32, 24, 20, 4), "M61 32v-5a7 7 0 0 1 14 0v5M68 40v4"],
  },
  search: {
    base: [c(42, 28, 16), "M53.5 39.5l14 14"],
    accent: ["M35 28h14"],
  },
  playtime: {
    base: [c(48, 32, 22), "M48 13v3M48 48v3M29 32h3M64 32h3"],
    accent: ["M48 22v10l7 5"],
  },
  accounts: {
    base: [c(36, 24, 7), "M23 47c0-7.5 5.8-12 13-12s13 4.5 13 12", c(57, 22, 5.5), "M53 33.3c1.2-.5 2.6-.8 4-.8 4.8 0 8.5 3 9.6 7.5"],
    accent: [c(74, 44, 9), "M74 40v8M70 44h8"],
  },
} as const;
export type EmptyName = keyof typeof EMPTY;

/** An empty-state picture (decorative: the message next to it carries the meaning). */
export function emptyArt(name: EmptyName, width = 96): SVGSVGElement {
  const s = el("svg", {
    viewBox: "0 0 96 64", width: String(width), height: String(Math.round(width * 2 / 3)), fill: "none", stroke: "currentColor",
    "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false", "data-empty": name, class: "rx-empty-art",
  });
  s.style.display = "block";
  s.style.margin = "4px auto 8px";
  s.style.flex = "none";
  const base = el("g", { style: "opacity:.55" });
  for (const d of EMPTY[name].base) base.append(el("path", { d }));
  const acc = el("g", { style: "stroke:var(--rx-brand,#c8161d)" });
  for (const d of EMPTY[name].accent) acc.append(el("path", { d }));
  s.append(base, acc);
  return s;
}
