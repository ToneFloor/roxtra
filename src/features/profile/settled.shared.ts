// When Roblox has finished adding the sections of a profile. They come one by one, and each pushes what stands below it.
import type { Ctx } from "../../core";
import { afterLoad } from "../../core/loaded";
import { CONTENT } from "./page.shared";
export { unseen } from "../../core/loaded"; // from here, so that a profile loads that file once

/** Nothing new for 1.5 s. A profile without any section: 5 s after it has loaded. Measured on a busy computer: the first section came up to 2.5 s after the load,
 *  the next ones up to 1 s apart. */
export const settled = (ctx: Ctx): Promise<void> => new Promise((done) => {
  let stop = () => {};
  afterLoad(ctx, 5000, done);
  ctx.each(`${CONTENT}>:not([id^=rx-],[data-rx-slot],[class^=rx-])`, () => { stop(); stop = ctx.after(1500, done); });
});
