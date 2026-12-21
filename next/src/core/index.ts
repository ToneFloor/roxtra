// What features import from the core: `import { h, send, type Ctx } from "../../core";`. It is already on the page, so this costs nothing.
// The request layer is its own file, loaded once by the first feature that needs it: "../../core/net".
export { h, report } from "./dom";
export { motion } from "./runtime";
export { setting } from "./settings/store";
export type { Child, Props } from "./dom";
export type { Page, PageName } from "./pages";
export type { SettingId, SettingValue } from "./settings/registry";
export type { Patch } from "./settings/store";
export type { Ctx, Early, Feature, On, Place, Slot, Start, When, Where } from "./types";
