// Not in parse.shared.ts: every profile page loads that at its start, and only parts that come later use this.
/** "3y 2m", "5m 3d", "12d", "today"; "" for a time ahead of now. Counts years of 365 and months of 30 days. */
export function span(from: number, now: number): string {
  const days = Math.floor((now - from) / 86_400_000);
  if (!(days >= 0)) return "";
  const y = Math.floor(days / 365), rest = days % 365, m = Math.floor(rest / 30), d = rest % 30;
  return y ? `${y}y${m ? ` ${m}m` : ""}` : m ? `${m}m${d ? ` ${d}d` : ""}` : d ? `${d}d` : "today";
}
