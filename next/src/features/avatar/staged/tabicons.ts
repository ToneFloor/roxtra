// Small pictures in front of Roblox's own tab names.
const TAB_SVG: Record<string, string> = {
  recent: "<circle cx='12' cy='12' r='9'/><path d='M12 7v5l3 2'/>",
  outfits: "<path d='M12 7a2 2 0 1 1 2-2M12 7v2L3 16h18l-9-7'/>",
  body: "<circle cx='12' cy='5' r='2.5'/><path d='M6 10h12M12 10v5m0 0l-3 6m3-6l3 6'/>",
  makeup: "<path d='M10 3h4l1 6H9zM8 9h8v12H8z'/>",
  clothing: "<path d='M9 3L4 6l2 4 2-1v12h8V9l2 1 2-4-5-3c-.5 1.5-1.5 2-3 2s-2.5-.5-3-2z'/>",
  special: "<path d='M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.6 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z'/>",
  accessories: "<path d='M3 17h18M6 17c0-6 2.5-9 6-9s6 3 6 9'/>",
  animations: "<circle cx='14' cy='4.5' r='2'/><path d='M7 21l3-6 3 2v4M10 15l1-5 4 3h4M11 10L7 11l-2 3'/>",
  emotes: "<circle cx='12' cy='12' r='9'/><path d='M8.5 14.5c2 2 5 2 7 0M9 9.5h.01M15 9.5h.01'/>",
  backgrounds: "<rect x='3' y='5' width='18' height='14' rx='2'/><path d='M3 16l5-5 4 4 3-3 6 6'/>",
};
const icons = Object.entries(TAB_SVG).map(([k, p]) => `li[data-rx-ico="${k}"]{--rx-ico:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>${p}</svg>`)}")}`).join("");
export const TAB_CSS = `ul li[data-rx-ico]>:first-child::before{content:"";display:inline-block;flex:none;width:16px;height:16px;margin-right:6px;vertical-align:-3px;background:currentColor;-webkit-mask:var(--rx-ico) center/contain no-repeat;mask:var(--rx-ico) center/contain no-repeat}${icons}`;
