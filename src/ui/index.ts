// The base of the UI kit: one file, loaded once, by the first feature that draws something. The other parts are files of their own, so a page
// pays only for what it uses. Signatures: api.ts. Looks, motion, which part holds what: docs/rewrite/DESIGN.md.
export type * from "./api";
export { mount, pageCss, use, windows } from "./style";
export { add, around, attr, focused, h, uid } from "./dom";
export { later, mask, real, seen, tip } from "./guard";
export { EASE, moving, MS, pose, run, still as isStill, type Job, type Pose } from "./motion/engine"; // setReduced: own-page.ts
export { AWAY, enter, exit, glide, onScreen } from "./motion/enter";
export { icon } from "./icon";
export { bar } from "./bar";
export { button, iconButton, oops } from "./button";

import { motion } from "../core";
import { exit } from "./motion/enter";
motion.leave = (el) => exit(el, { remove: false }); // what a switched-off feature had on the page leaves like everything else
