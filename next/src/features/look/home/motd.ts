// The retro greeting's messages: reading a list, filling in names, picking one. Pure. The build checks messages/motd.txt with the same rules.
export const MOTD_MAX = 140;
const HOLDERS = ["name", "displayName", "username", "time"];
/** Invisible characters: control codes, zero-width and direction marks. They can scramble a line on screen. */
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;

export type MotdError = { line: number; text: string; reason: string };

function wrong(msg: string): string | null {
  const length = [...msg].length;
  if (length > MOTD_MAX) return `longer than ${MOTD_MAX} characters (${length})`;
  let unknown = "";
  const rest = msg.replace(/\{(\w+)\}/g, (_, k: string) => { if (!HOLDERS.includes(k)) unknown ||= k; return ""; });
  if (unknown) return `unknown placeholder {${unknown}} (use ${HOLDERS.map((p) => `{${p}}`).join(" ")})`;
  return /[{}]/.test(rest) ? "stray { or } (placeholders look like {name})" : null;
}

/** One message per line. `#` starts a comment, `\#` a message with a #. A bad line is left out and reported. */
export function parseMotd(text: string | undefined): { messages: string[]; errors: MotdError[]; dupes: number } {
  const messages = new Map<string, string>(), errors: MotdError[] = [];
  let dupes = 0;
  (text ?? "").split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (line.startsWith("#")) return;
    const msg = line.replace(/^\\#/, "#").replace(/\s+/g, " ").replace(UNSEEN, "").replace(/ {2,}/g, " ").trim(), key = msg.toLowerCase();
    if (!msg) return;
    const reason = wrong(msg);
    if (reason) errors.push({ line: i + 1, text: msg, reason });
    else if (messages.has(key)) dupes++;
    else messages.set(key, msg);
  });
  return { messages: [...messages.values()], errors, dupes };
}

export const timeGreeting = (hour: number): string => hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";

export type FillCtx = { displayName: string; username: string; hour: number };
/** Names go in as they are: a name like "{time}" is never filled in again. */
export function fillMessage(message: string, c: FillCtx): string {
  const name = c.displayName || c.username || "friend", values: Record<string, string> = { name, displayName: name, username: c.username || c.displayName || "friend", time: timeGreeting(c.hour) };
  return message.replace(/\{(name|displayName|username|time)\}/g, (_, k: string) => values[k]!);
}
/** It shows the viewer's name: mask that line as "ownName". */
export const usesName = (message: string): boolean => /\{(name|displayName|username)\}/.test(message);

/** `source`: home.greetingSource. */
export function messagePool(source: string, builtin: readonly string[], mine: string): string[] {
  if (source === "builtin") return [...builtin];
  if (source !== "mine" && source !== "both") return [];
  const own = parseMotd(mine).messages, seen = new Set(own.map((m) => m.toLowerCase()));
  return source === "mine" ? own : [...own, ...builtin.filter((m) => !seen.has(m.toLowerCase()))];
}
/** Any message but the `last` one, as long as there is another. */
export function pickMessage(pool: readonly string[], last: string | null, rand: () => number = Math.random): string | null {
  const other = pool.length > 1 ? pool.filter((m) => m !== last) : pool;
  return other[Math.min(other.length - 1, Math.floor(rand() * other.length))] ?? null;
}
