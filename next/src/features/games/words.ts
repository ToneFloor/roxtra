// Numbers as the pages show them, and the few colours of what is drawn before the UI kit is there.
export const MUTED = "var(--rx-text-muted,var(--color-content-muted,#6a6f81))", STRONG = "var(--rx-text-strong,var(--color-content-emphasis,inherit))";
export const WARN = "var(--rx-warn,#b7791f)";
export const whole = (n: number): string => n.toLocaleString();
export const plural = (n: number, one: string): string => `${whole(n)} ${one}${n === 1 ? "" : "s"}`;
