// The Tools menu of the framed editor asks for the UGC Tester: that window belongs to the page. It only shows items; nothing is worn or bought.
import { report, type Ctx } from "../../../core";
import { openTester } from "../../catalog-buying/public";
import type { Say } from "./link";

export const open = (ctx: Ctx, items: Extract<Say, { rxEditor: "tester" }>["items"]): Promise<void> => openTester(ctx, items).catch((e: unknown) => { report("avatar tester", e); throw e; }); // seat.ts tells the user
