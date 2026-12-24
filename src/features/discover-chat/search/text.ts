// The suggestions under Roblox's search box: comparing words, and what the typed text asks for. Pure.
// Same scores as catalog-buying/search/text.ts (areas don't share code): change both.

/** Letters without decoration: 𝐀, Ａ and Ⓐ are A, ﬁ is fi, and accents go. Only those of U+0300 to U+036F: Hindi vowels and Japanese voicing marks make
 *  another word. ™ and ℠ stay signs: as the letters "tm" they would stick to the word before them. */
const plain = (s: string): string => s.replace(/[^™℠]+/g, (part) => part.normalize("NFKD").replace(/[\u0300-\u036f]+/g, ""));
/** For comparing: plain letters in lower case. */
export const fold = (s: string): string => plain(s).toLowerCase().normalize("NFC"); // last: NFKD takes カ and its voicing mark apart
/** At most `max` long, never ending inside a character (an emoji can be many codes long). */
export function cut(s: string, max: number): string {
  if (s.length <= max) return s;
  let end = 0;
  for (const { index, segment } of new Intl.Segmenter().segment(s)) { if (index + segment.length > max) break; end = index + segment.length; }
  return s.slice(0, end);
}
/** One space between words, none at the ends. */
const tidy = (s: string): string => s.split(/\s+/).filter(Boolean).join(" ");
// a word starts with a letter or digit: the invisible mark after many emoji is no word
const wordsOf = (s: string): string[] => s.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];

/** 100 the same, 90 the name starts with it, 78 a word does, 72 every typed word starts one, 50 somewhere inside, 25 the words are, but apart, 0 no match. */
export function matchScore(query: string, name: string): number {
  const q = tidy(fold(query)), t = tidy(fold(name));
  if (!q || !t) return 0;
  if (q === t) return 100;
  const typed = wordsOf(q), title = wordsOf(t), words = typed.join(" "), all = title.join(" ");
  if (t.startsWith(q) || (words && all.startsWith(words))) return 90;
  if (words && typed.every((w) => title.some((x) => x.startsWith(w)))) return typed.length === 1 ? 78 : 72;
  if (t.includes(q) || (words && all.includes(words))) return 50;
  return typed.length > 1 && typed.every((w) => t.includes(w)) ? 25 : 0;
}

/** The name part of a Roblox address. Roblox ignores it, so any word does for a name without usable letters. */
export const slug = (s: string): string => plain(s).match(/\w+/g)?.join("-") ?? "unnamed";

/** 3 to 20 letters, digits or underscores; one underscore at most, not at an end. */
export const isUsername = (s: string): boolean => /^(?=.{3,20}$)[a-z\d]+(?:_[a-z\d]+)?$/i.test(s);

/** A pasted id (as long as in catalog-buying/search/query.ts) or a link to a page with one: Roblox's own search handles those. */
const PASTED = /^(?:\d{8,16}|(?:https?:\/\/)?(?:www\.)?roblox\.com\/(?:[^\s?#]*\/)?\d+(?:[/?#]\S*)?)$/i;
/** `ask`: worth asking Roblox. `text` is there either way: friends are matched on it without a request. */
export function readQuery(input: string): { text: string; username: string | null; ask: boolean } {
  const typed = tidy(input.normalize("NFC")), prefix = "@#$&".includes(typed.charAt(0)) ? typed.charAt(0) : "";
  const text = typed.slice(prefix.length).trimStart(), pasted = PASTED.test(text), name = text.replace(/^@/, "");
  return { text, username: !pasted && (!prefix || prefix === "@") && isUsername(name) ? name : null, ask: text.length >= 2 && !pasted };
}
