// The old name of public.ts, until every area imports that one.
import { hides as asked, type Part } from "../../core";
import type { Get } from "./public";
export * from "./public";
/** Use `hides(part)` from "../../core" instead. */
export const hides = (get: Get, part: Part): boolean => asked(part, get);
