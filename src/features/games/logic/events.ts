// A game's events: reading Roblox's answers, and which of them are over. Pure.
import { clip, count, positiveId, rec, rows, str, time } from "./read";

export type GameEvent = { readonly id: string; readonly title: string; readonly text: string; readonly category: string; readonly end: number | null; readonly picture: number | null };

const first = (list: unknown) => (Array.isArray(list) ? rec(list[0]) : null);
/** "newContent" -> "New content". */
const words = (key: string) => { const w = key.replace(/([a-z\d])([A-Z])/g, "$1 $2").toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };

/** `virtual-events/v2/universes/{id}/experience-events`. */
export function parseEvents(raw: unknown): GameEvent[] {
  const out: GameEvent[] = [];
  for (const row of rows(raw)) {
    const e = rec(row), id = typeof e?.id === "number" ? String(e.id) : str(e?.id);
    if (!e || !/^[\w-]{1,64}$/.test(id)) continue; // it becomes part of an address
    const text = [e.subtitle, e.displaySubtitle, e.description].map((t) => str(t).trim()).find(Boolean) ?? "";
    out.push({
      id,
      title: clip(str(e.title).trim() || str(e.displayTitle).trim() || "Event", 120), // two lines
      text: clip(text, 300), // a short paragraph; a card shows two lines of it
      category: clip(words(str(first(e.eventCategories)?.category).trim()), 40), // a few words
      end: time(rec(e.eventTime)?.endUtc),
      picture: positiveId(first(e.thumbnails)?.mediaId),
    });
  }
  return out;
}
/** `virtual-events/v1/virtual-events/{id}/rsvps/counters`. null: not known, which is not 0. */
export const parseGoing = (raw: unknown): number | null => count(rec(rec(raw)?.counters)?.going);
/** The ones that are over, the latest first. Roblox shows the others itself. */
export const past = (events: readonly GameEvent[], now: number): GameEvent[] => events.filter((e) => e.end !== null && e.end <= now).sort((a, b) => b.end! - a.end!);
