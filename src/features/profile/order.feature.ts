// The order of a profile's sections: Currently Wearing, Friends, Communities, Favorites, the rest, Inventory last.
import type { Feature, Start } from "../../core";

export const feature: Feature = { on: { any: ["profile.wearing", "profile.friendsRow"] }, pages: ["profile"], when: "now" };

// It reads no setting: the whole order stands while either is on, as in 0.8.0, so there is nothing to watch.
export const start: Start = (ctx) => {
  ctx.style(`.profile-content{display:flex;flex-direction:column}
.profile-content>*{order:5;min-width:0}
.profile-content>.profile-currently-wearing{order:1}
.profile-content>:is(.react-friends-carousel-container,#rx-friends){order:2}
.profile-content>.profile-communities{order:3}
.profile-content>.profile-favorite-experiences{order:4}
.profile-content>#rx-limiteds{order:6}.profile-content>#rx-gc{order:7}.profile-content>#rx-pinv{order:9}
.profile-communities .scroll-arrow{top:56px!important;bottom:auto!important}`);
};
