// A thin ring with a gap around the avatar in the profile header. The idea is RoValra's (GPL-3.0) src/content/features/profile/improvedAvatarCard.js,
// https://github.com/NotValra/RoValra.
import type { Feature, Start } from "../../core";

export const feature: Feature = { on: "profile.avatarCard", pages: ["profile"], when: "now" };
export const start: Start = (ctx) => { ctx.style(".user-profile-header-details-avatar-container .avatar-card-fullbody{outline:1px solid color-mix(in srgb,currentColor 30%,transparent);outline-offset:5px}"); };
