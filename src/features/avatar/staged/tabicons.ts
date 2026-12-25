// A small picture in front of the names of Roblox's own tabs, from CSS alone. look/recent.ts (tabIcon) picks which.
import { iClock, iHanger, iPerson, iStar } from "../../../ui/icons";

export const ICONS = {
  recent: iClock,
  avatars: iPerson,
  /** a whole figure, arms out */
  body: "M10 5a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M5 10.5l5-1h4l5 1M10 9.5v5L8.5 20.5M14 9.5v5l1.5 6M10 14.5h4",
  /** a lipstick */
  makeup: "M8 12.5h8v8H8zM9.5 12.5V7l5-3.5v9M8 16h8",
  clothing: iHanger,
  special: iStar,
  /** a top hat */
  accessories: "M3.5 18h17M7 18L6.5 5.5h11L17 18M6.9 14h10.2",
  /** a figure in mid-step */
  animations: "M13 4.8a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0M13 9.5l-2 5 3.5 2.5V21M11 14.5L9.5 18H5M7 12l2-3 4 .5 2 2.5h3",
  /** a laughing face */
  emotes: "M3.5 12a8.5 8.5 0 1 0 17 0a8.5 8.5 0 1 0 -17 0M9 9v.8M15 9v.8M7.8 13.5h8.4a4.2 4.2 0 0 1-8.4 0z",
  /** hills and a sun in a frame */
  backgrounds: "M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M14.5 8.8a.8 .8 0 1 0 1.6 0a.8 .8 0 1 0 -1.6 0",
};
const file = (d: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`)}")`;
const tab = (name = "") => `ul#horizontal-tabs>li[data-rx-ico${name && `="${name}"`}]>:first-child::before`;

/** For the page, not for our closed boxes. Every line is at least as high as 1em, so the row keeps its height. */
const css = () => `${tab()}{content:"";display:inline-block;width:1em;height:1em;margin-inline-end:.3em;vertical-align:-.125em;background:currentColor;mask:var(--rx-tab-ico) center/contain no-repeat}
${Object.entries(ICONS).map(([name, d]) => `${tab(name)}{--rx-tab-ico:${file(d)}}`).join("\n")}`;
export const TAB_CSS = /* @__PURE__ */ css(); // the full editor takes only the pictures
