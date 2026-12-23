// The order of a profile's sections: Currently Wearing, Friends, Communities, Favorites (4: with tabs their row, 5: its sections), the rest, Inventory last.
import type { Feature, Start } from "../../core";

export const feature: Feature = { on: { any: ["profile.wearing", "profile.friendsRow"] }, pages: ["profile"], when: "now" };

// The last rule: while Roblox starts, it empties the profile and fills it again. Our parts would stand alone at the top for seconds and then jump
// away, so they wait unseen, their room kept. A private or empty profile never fills: it shows them after 4 s.
// It reads no setting: the whole order stands while either is on, as in 0.8.0, so there is nothing to watch.
export const start: Start = (ctx) => {
  ctx.style(`.profile-content{display:flex;flex-direction:column}
.profile-content>*{order:6;min-width:0}
.profile-content>.profile-currently-wearing{order:1}
.profile-content>:is(.react-friends-carousel-container,#rx-friends){order:2}
.profile-content>.profile-communities{order:3}
.profile-content>.profile-favorite-experiences{order:4}
.profile-content>#rx-limiteds{order:7}.profile-content>#rx-pinv{order:9}
.profile-communities .scroll-arrow{top:56px!important;bottom:auto!important}
.profile-content:not(:has(>:not([id^=rx-],[data-rx-slot],[class^=rx-])))>*{visibility:hidden;animation:rx-late 0s 4s forwards}@keyframes rx-late{to{visibility:visible}}`);
};
