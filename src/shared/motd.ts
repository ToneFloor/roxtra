// Retro Home greeting: the "message of the day" rules. Pure (no DOM, no chrome.*), unit-tested in test/unit/motd.test.mjs.
// build.mjs runs parseMotd(strict) over messages/motd.txt and fails the build on a bad line; the page runs it (lenient) over
// the user's own list from the settings textarea, where a bad line is just skipped.

export const MOTD_MAX = 140;
/** Placeholders a message may use. {name} is the display name (same as {displayName}). */
export const PLACEHOLDERS = ["name", "displayName", "username", "time"] as const;
export type MotdSource = "builtin" | "mine" | "both" | "none";
export type MotdError = { line: number; text: string; reason: string };

// C0/C1 control characters, zero-width and bidi controls: invisible, and can scramble a line on screen
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;
const NAMED = /\{(name|displayName|username)\}/;

/** One message per line. `#` starts a comment line (write `\#` to start a message with #); blank lines are ignored.
 *  Control characters are stripped, runs of spaces collapsed, exact duplicates (ignoring case) dropped.
 *  Errors: longer than MOTD_MAX, an unknown `{placeholder}`, or a stray `{` / `}`. */
export function parseMotd(text: string): { messages: string[]; errors: MotdError[]; dupes: number } {
  const messages: string[] = [], errors: MotdError[] = [];
  const seen = new Set<string>();
  let dupes = 0;
  String(text ?? "").split(/\r\n|\r|\n/).forEach((raw, i) => {
    const t = raw.trim();
    if (!t || t.startsWith("#")) return;
    const msg = t.replace(/^\\#/, "#").replace(/\s+/g, " ").replace(CONTROL, "").replace(/ {2,}/g, " ").trim();
    if (!msg) return;
    const reason = checkLine(msg);
    if (reason) { errors.push({ line: i + 1, text: msg, reason }); return; }
    const key = msg.toLowerCase();
    if (seen.has(key)) { dupes++; return; }
    seen.add(key);
    messages.push(msg);
  });
  return { messages, errors, dupes };
}

function checkLine(msg: string): string | null {
  if ([...msg].length > MOTD_MAX) return `longer than ${MOTD_MAX} characters (${[...msg].length})`;
  const rest = msg.replace(/\{(\w+)\}/g, (m, k: string) => ((PLACEHOLDERS as readonly string[]).includes(k) ? "" : `\u0000${k}\u0000`));
  const bad = /\u0000(\w+)\u0000/.exec(rest);
  if (bad) return `unknown placeholder {${bad[1]}} (use ${PLACEHOLDERS.map((p) => `{${p}}`).join(" ")})`;
  if (/[{}]/.test(rest)) return "stray { or } (placeholders look like {name})";
  return null;
}

/** "Good morning" 5:00-11:59, "Good afternoon" 12:00-17:59, "Good evening" otherwise (local hour). */
export function timeGreeting(hour: number): string {
  return hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";
}

export type FillCtx = { displayName: string; username: string; hour: number };
/** Fill the placeholders. A missing name falls back to "friend" / the other name, so a message never shows "{name}". */
export function fillMessage(tpl: string, c: FillCtx): string {
  const dn = c.displayName || c.username || "friend";
  const un = c.username || c.displayName || "friend";
  const v: Record<string, string> = { name: dn, displayName: dn, username: un, time: timeGreeting(c.hour) };
  return tpl.replace(/\{(name|displayName|username|time)\}/g, (_, k: string) => v[k]);
}

/** True when the message shows the viewer's name (Streamer mode blurs such a line). */
export const usesName = (tpl: string): boolean => NAMED.test(tpl);

/** The messages to pick from for a source. The user's own lines come first in "both" only for dedupe; order does not matter. */
export function messagePool(source: string, builtin: readonly string[], mine: string): string[] {
  const own = source === "mine" || source === "both" ? parseMotd(mine).messages : [];
  const base = source === "builtin" || source === "both" ? builtin : [];
  if (source === "both") {
    const seen = new Set(own.map((m) => m.toLowerCase()));
    return [...own, ...base.filter((m) => !seen.has(m.toLowerCase()))];
  }
  return source === "mine" ? own : [...base];
}

/** A random message other than `last` (the previous page load's template) whenever the pool has another one. */
export function pickMessage(pool: readonly string[], last: string | null, rand: () => number = Math.random): string | null {
  if (!pool.length) return null;
  const options = pool.length > 1 && last != null && pool.includes(last) ? pool.filter((m) => m !== last) : pool;
  return options[Math.min(options.length - 1, Math.floor(rand() * options.length))];
}
