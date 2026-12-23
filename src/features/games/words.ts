// Numbers as the pages show them, and the few colours of what is drawn before the UI kit is there.
import { number } from "../../core/format";
export const MUTED = "var(--rx-text-muted,var(--color-content-muted,#6a6f81))", STRONG = "var(--rx-text-strong,var(--color-content-emphasis,inherit))";
export const WARN = "var(--rx-warn,#b7791f)";
export { number as whole };
export const plural = (n: number, one: string): string => `${number(n)} ${one}${n === 1 ? "" : "s"}`;
