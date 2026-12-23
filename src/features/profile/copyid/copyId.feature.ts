// The right-click menu was used: the worker has no clipboard, so the page copies.
import type { Feature, Start } from "../../../core";
import { copy as asked } from "../../foundation/public";
import { copyIt } from "./copy";

export const feature: Feature = { on: "ui.contextMenu", pages: "*", when: { message: "rx-copy" } };
export const start: Start = (ctx) => ctx.receive(asked, (c) => copyIt(ctx, c));
