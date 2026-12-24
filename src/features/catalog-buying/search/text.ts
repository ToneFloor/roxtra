// Comparing words, and plain lines out of other people's texts. Pure. discover-chat/search/text.ts gives the same scores: change both.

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
export const tidy = (s: string): string => s.split(/\s+/).filter(Boolean).join(" ");
// a word starts with a letter or digit: the invisible mark after many emoji is no word
const wordsOf = (s: string): string[] => s.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? [];

/** 100 the same, 90 the title starts with it, 78 a word does, 72 every typed word starts one, 50 somewhere inside, 25 the words are, but apart,
 *  10 only the letters in this order (`fuzzy`), 0 no match. people.ts adds 2 and must not reach the next step. */
export function matchScore(query: string, candidate: string, fuzzy = false): number {
  const q = tidy(fold(query)), t = tidy(fold(candidate));
  if (!q || !t) return 0;
  if (q === t) return 100;
  const typed = wordsOf(q), title = wordsOf(t), words = typed.join(" "), all = title.join(" ");
  if (t.startsWith(q) || (words && all.startsWith(words))) return 90;
  if (words && typed.every((w) => title.some((x) => x.startsWith(w)))) return typed.length === 1 ? 78 : 72;
  if (t.includes(q) || (words && all.includes(words))) return 50;
  if (typed.length > 1 && typed.every((w) => t.includes(w))) return 25;
  // fewer letters, or a longer title, and nearly everything would match
  return fuzzy && typed.length === 1 && words.length >= 4 && t.length <= 40 && inOrder(words, t) ? 10 : 0;
}
function inOrder(letters: string, s: string): boolean {
  let at = 0;
  for (const c of letters) { const i = s.indexOf(c, at); if (i < 0) return false; at = i + c.length; }
  return true;
}

/** The name part of a Roblox address. Roblox ignores it, so any word does for a name without usable letters. */
export const slug = (s: string): string => plain(s).match(/\w+/g)?.join("-") ?? "unnamed";

/** Markdown (Creator Docs, forum) as one plain line. */
export function cleanSummary(s: string, max = 160): string {
  const line = s.replace(/!?\[([^\[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1").replace(/!?\[([^\[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1") // twice: a picture can be a link's words
    .replace(/`+/g, "")
    .replace(/\*\*(?=\S)(.*?\S)\*\*/gs, "$1").replace(/\*(?=\S)(.*?\S)\*/gs, "$1")
    // an underscore inside a word, or a lone one like __index, is part of the name
    .replace(/(?<![\p{L}\p{N}_])__(?=\S)(.*?\S)__(?![\p{L}\p{N}_])/gsu, "$1").replace(/(?<![\p{L}\p{N}_])_(?=\S)(.*?\S)_(?![\p{L}\p{N}_])/gsu, "$1")
    .replace(/(?<![\w.])(?:Class|Enum|Datatype|Library|Global|Function|Property|Method|Event|Callback)\.(?=[A-Za-z_])/g, "")
    .replace(/\s+/g, " ").trim();
  return line.length <= max ? line : `${cut(line, max - 1).trimEnd()}…`;
}
