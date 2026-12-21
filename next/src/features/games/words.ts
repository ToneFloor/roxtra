// Dates and numbers as the pages show them, and the few colours of what is drawn before the UI kit is there.
export const MUTED = "var(--rx-text-muted,var(--color-content-muted,#6a6f81))", STRONG = "var(--rx-text-strong,var(--color-content-emphasis,inherit))", LINE = "var(--rx-line,var(--color-stroke-default,rgb(128 128 128/.25)))";
export const WARN = "var(--rx-warn,#b7791f)", GOOD = "var(--rx-pos,#2e9e5b)";
export const date = (t: number | string): string => {
  const d = new Date(t);
  return Number.isFinite(d.getTime()) ? d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
};
export const whole = (n: number): string => n.toLocaleString();
export const plural = (n: number, one: string): string => `${whole(n)} ${one}${n === 1 ? "" : "s"}`;
