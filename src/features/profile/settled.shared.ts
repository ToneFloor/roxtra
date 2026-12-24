// When Roblox has finished adding the sections of a profile. They come one by one, up to a second apart, and each pushes what stands below it.
import type { Ctx } from "../../core";
import { afterLoad } from "../../core/loaded";
import { CONTENT } from "./page.shared";
export { unseen } from "../../core/loaded"; // from here, so that a profile loads that file once

/** Nothing new for a second. A profile without any section: 3 s after it has loaded. */
export const settled = (ctx: Ctx): Promise<void> => new Promise((done) => {
  let stop = () => {};
  afterLoad(ctx, 3000, done);
  ctx.each(`${CONTENT}>:not([id^=rx-],[data-rx-slot],[class^=rx-])`, () => { stop(); stop = ctx.after(1000, done); });
});
