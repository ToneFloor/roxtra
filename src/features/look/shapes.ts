// What the Font, Corners and Look settings stand for. Apart, so the theme pack export needs nothing else of the page CSS.
export const FONTS: Readonly<Record<string, string>> = { system: 'system-ui,-apple-system,"Segoe UI",sans-serif', verdana: 'Verdana,Tahoma,"Segoe UI",sans-serif', mono: "ui-monospace,Consolas,monospace" };
export const CORNERS: Readonly<Record<string, string>> = { square: "0", sharp: "2px", round: "18px" };
/** The kit's times, with the same numbers for pages where the kit is not loaded. */
export const time = (n: 1 | 2 | 3): string => `var(--rx-dur-${n},${[120, 180, 240][n - 1]}ms) var(--rx-ease,cubic-bezier(.2,0,0,1))`;
/** Roblox's light or dark that a look (look.style) is made for. */
export const lookMode = (style: string): "" | "light" | "dark" => style === "off" ? "" : style === "daylight" || style === "block" ? "light" : "dark";
/** Any Roblox page, stronger than Roblox's own rules. Its newer pages (/my/avatar, /my/messages) have no rbx-body. */
export const BODY = "body:is(.rbx-body,.nav-slots)";
/** Roblox's verified badge has the highlight's class. It says who somebody is, so it stays Roblox's blue whatever the highlight is. */
export const VERIFIED = "body:is(.rbx-body,.nav-slots) [class*=icon-filled-verified].content-system-emphasis{color:#335fff}";
