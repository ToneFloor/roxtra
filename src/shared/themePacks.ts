// Built-in theme packs (data). Only the settings UI imports this file: a page never carries it. Applying one stores its
// compiled CSS like any imported pack (src/shared/themePack.ts). Rules for built-ins (checked by test/unit/themepack.test.mjs):
// they validate with no warnings, every readable pair passes 4.5:1, and no page, panel, bar or accent colour is blue or purple.

const HOME = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" d="M3 11 12 4l9 7M5 10v10h5v-6h4v6h5V10"/></svg>`;
const SEARCH = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" d="M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 21 21"/></svg>`;
const BELL = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4"/></svg>`;

export type BuiltinPack = { id: string; blurb: string; pack: Record<string, unknown> };

export const BUILTIN_PACKS: BuiltinPack[] = [
  { id: "classic-2012", blurb: "Grey page, white boxes, square corners, Verdana and a dark top bar. Pairs with Layout > Retro options.", pack: {
    roxtraTheme: 1, name: "Classic 2012", author: "ROXTRA", version: "1.0", mode: "light",
    description: "The boxy, bordered Roblox of the early 2010s.",
    colors: { background: "#ececec", surface: "#ffffff", surfaceRaised: "#ffffff", surfaceInset: "#e1e1e1", text: "#333333", textStrong: "#191919", textMuted: "#575757",
      link: "#0b5394", accent: "#027a3a", accentText: "#ffffff", button: "#dcdcdc", buttonText: "#191919", input: "#ffffff", inputText: "#191919", inputBorder: "#a7a7a7",
      border: "#c3c3c3", borderStrong: "#a7a7a7", hover: "rgba(0,0,0,.05)", press: "rgba(0,0,0,.09)", topBar: "#191919", topBarText: "#ffffff", sidebar: "#f2f2f2", sidebarText: "#191919",
      card: "#ffffff", modal: "#ffffff", scrollbar: "#b5b5b5", scrollbarTrack: "#ececec", selection: "#cfcfcf", selectionText: "#191919", focus: "#191919",
      success: "#027a3a", warning: "#8a5a00", danger: "#b30000" },
    sizes: { radius: 0, radiusSmall: 0 },
    fonts: { body: "Verdana, Tahoma, \"Segoe UI\", sans-serif" },
    css: "body.rbx-body :is(.game-card-container,.catalog-item-container,.item-card-container){border:1px solid #c3c3c3;padding:4px}" } },
  { id: "midnight-red", blurb: "Near-black with a deep red accent. Calm, high contrast.", pack: {
    roxtraTheme: 1, name: "Midnight Red", author: "ROXTRA", version: "1.0", mode: "dark",
    description: "Warm near-black surfaces, a deep red highlight.",
    colors: { background: "#0e0c0d", surface: "#171314", surfaceRaised: "#1f191a", surfaceInset: "#241d1e", text: "#d9d2d3", textStrong: "#f5efef", textMuted: "#b3a8aa",
      link: "#ff8f86", accent: "#c62f2f", accentText: "#ffffff", button: "rgba(255,235,235,.10)", buttonText: "#f5efef", input: "#1f191a", inputText: "#f5efef", inputBorder: "rgba(255,235,235,.18)",
      border: "rgba(255,235,235,.12)", borderStrong: "rgba(255,235,235,.22)", hover: "rgba(255,220,220,.07)", press: "rgba(255,220,220,.12)", topBar: "#140f10", topBarText: "#f5efef",
      sidebar: "#140f10", sidebarText: "#e8e0e1", modal: "#1f191a", scrollbar: "#5a2a2c", scrollbarTrack: "#0e0c0d", selection: "#7a1f22", selectionText: "#ffffff", focus: "#ff6b63",
      success: "#4cc274", warning: "#e5a823", danger: "#ff8a80", iconColor: "#ff8f86" },
    sizes: { radius: 10 } } },
  { id: "paper", blurb: "Warm off-white paper, ink-dark text, a rust accent and serif headings.", pack: {
    roxtraTheme: 1, name: "Paper", author: "ROXTRA", version: "1.0", mode: "light",
    description: "Soft paper tones that are easy on the eyes in daylight.",
    colors: { background: "#f5f1e8", surface: "#fbf8f2", surfaceRaised: "#fffdf8", surfaceInset: "#ece6d9", text: "#3d372f", textStrong: "#1f1b16", textMuted: "#62594e",
      link: "#8a3b12", accent: "#8a3b12", accentText: "#fffdf8", button: "rgba(60,45,25,.10)", buttonText: "#1f1b16", input: "#fffdf8", inputText: "#1f1b16", inputBorder: "rgba(60,45,25,.28)",
      border: "rgba(60,45,25,.14)", borderStrong: "rgba(60,45,25,.24)", hover: "rgba(60,45,25,.06)", press: "rgba(60,45,25,.10)", topBar: "#efe9dc", topBarText: "#1f1b16",
      sidebar: "#efe9dc", sidebarText: "#2b261f", card: "#fbf8f2", modal: "#fbf8f2", scrollbar: "#c9bda8", scrollbarTrack: "#f5f1e8", selection: "#e8d3b0", selectionText: "#1f1b16",
      focus: "#8a3b12", success: "#2f6b2f", warning: "#8a5a00", danger: "#a8231b" },
    sizes: { radius: 6 },
    fonts: { heading: "Georgia, \"Times New Roman\", serif" } } },
  { id: "terminal", blurb: "Green on black, monospace, square corners, line icons.", pack: {
    roxtraTheme: 1, name: "Terminal", author: "ROXTRA", version: "1.0", mode: "dark",
    description: "Phosphor green on black.",
    colors: { background: "#050805", surface: "#0a100a", surfaceRaised: "#0f170f", surfaceInset: "#0c140c", text: "#8af59e", textStrong: "#b6ffc4", textMuted: "#5fcf78",
      link: "#d6ff6b", accent: "#33ff66", accentText: "#031a08", button: "rgba(51,255,102,.12)", buttonText: "#b6ffc4", input: "#0a100a", inputText: "#b6ffc4", inputBorder: "#1f5c2c",
      border: "rgba(51,255,102,.22)", borderStrong: "rgba(51,255,102,.4)", hover: "rgba(51,255,102,.08)", press: "rgba(51,255,102,.14)", topBar: "#000000", topBarText: "#33ff66",
      sidebar: "#000000", sidebarText: "#8af59e", card: "#0a100a", modal: "#0a100a", scrollbar: "#1f5c2c", scrollbarTrack: "#050805", selection: "#33ff66", selectionText: "#031a08",
      focus: "#d6ff6b", success: "#33ff66", warning: "#ffd166", danger: "#ff6b6b", iconColor: "#33ff66" },
    sizes: { radius: 0, radiusSmall: 0 },
    fonts: { body: "ui-monospace, Consolas, \"Courier New\", monospace" },
    icons: { navHome: HOME, topSearch: SEARCH, topNotifications: BELL } } },
];
