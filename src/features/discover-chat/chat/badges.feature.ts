// "Hide chat unread badges": CSS only, for the count in both chat headers.
import type { Feature, Start } from "../../../core";

export const feature: Feature = { on: "chat.noBadges", pages: "*", when: "now" };
export const start: Start = (ctx) => { ctx.style(`:is(#chat-container,.react-chat-root) [class~="min-height-[48px]"] .foundation-web-badge,.react-chat-dialog-unread-badge{display:none!important}`); };
