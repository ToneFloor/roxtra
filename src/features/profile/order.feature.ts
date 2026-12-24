// The order of a profile's sections: Currently Wearing, Friends, Communities, Favorites (4: with tabs their row, 5: its sections), the rest, Inventory last.
import type { Feature, Start } from "../../core";
import { FRIENDS } from "./page.shared";
import { settled, unseen } from "./settled.shared";

export const feature: Feature = { on: { any: ["profile.wearing", "profile.friendsRow"] }, pages: ["profile"], when: "now" };

// Unseen: while Roblox starts, it empties the profile and fills it again. Our parts would stand alone at the top for seconds and then jump
// away, so they wait unseen, their room kept. A private or empty profile never fills: it shows them 3 s after the page has loaded.
// It reads no setting: the whole order stands while either is on, as in 0.8.0, so there is nothing to watch.
export const start: Start = (ctx) => {
  ctx.style(`.profile-content{display:flex;flex-direction:column}
.profile-content>*{order:6;min-width:0}
.profile-content>.profile-currently-wearing{order:1}
${FRIENDS},.profile-content>#rx-friends{order:2}
.profile-content>.profile-communities{order:3}
.profile-content>.profile-favorite-experiences{order:4}
.profile-content>#rx-limiteds{order:7}.profile-content>#rx-pinv{order:9}
.profile-communities .scroll-arrow{top:56px!important;bottom:auto!important}`);
  unseen(ctx, ".profile-content:not(:has(>:not([id^=rx-],[data-rx-slot],[class^=rx-])))>*", 3000);
  const last = ctx.style(".profile-content>:is(#rx-limiteds,#rx-pinv){visibility:hidden}"); // below all that Roblox still adds
  void settled(ctx).then(() => last(""));
};
