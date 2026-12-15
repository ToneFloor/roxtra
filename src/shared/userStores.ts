// The per-account local stores of the content scripts: which base keys each family owns, and the migration of the old
// unscoped keys. The mechanics (scopedKey, migrateUnscoped, readScoped ...) are in userScope.ts; this file is only the list.
// The base strings are literals on purpose (this file must stay free of imports from the feature modules); the unit test
// test/unit/userstores.test.mjs fails if one of them drifts from the constant the feature module uses.
//
//   family            group  bases (real key = base + "@<userId>")
//   friend pins/track  fr    roxtra.friends.pins, roxtra.friends.track
//   game bookmarks     bm    roxtra.gameBookmarks
//   discover           dc    roxtra.hiddenGames, roxtra.playlists
//   event reminders    ev    roxtra.eventReminders
//   search history     ps    roxtra.searchHistory
//   profile notes      pn    roxtra.profile.notes
//   friend categories  tg    roxtra.tags.cats
//   servers            sv    roxtra.servers.recent, roxtra.servers.private
//   trade dates        td    roxtra.tradeDates
//   trade rules + log  tr    roxtra.tradeRules
//   game completion    cp    roxtra.completion.v1
//   outfits            of    roxtra.outfitRotator, roxtra.gameOutfits   (outfit ids belong to one account; see migrateOutfits)
import { migrateUnscoped, validUserId, type Area } from "./userScope";

export type Group = { readonly name: string; readonly bases: readonly string[] };

export const G_FRIENDS: Group = { name: "fr", bases: ["roxtra.friends.pins", "roxtra.friends.track"] };
export const G_BOOKMARKS: Group = { name: "bm", bases: ["roxtra.gameBookmarks"] };
export const G_DISCOVER: Group = { name: "dc", bases: ["roxtra.hiddenGames", "roxtra.playlists"] };
export const G_EVENTS: Group = { name: "ev", bases: ["roxtra.eventReminders"] };
export const G_SEARCH: Group = { name: "ps", bases: ["roxtra.searchHistory"] };
export const G_NOTES: Group = { name: "pn", bases: ["roxtra.profile.notes"] };
export const G_CATS: Group = { name: "tg", bases: ["roxtra.tags.cats"] };
export const G_SERVERS: Group = { name: "sv", bases: ["roxtra.servers.recent", "roxtra.servers.private"] };
export const G_TRADEDATES: Group = { name: "td", bases: ["roxtra.tradeDates"] };
export const G_TRADERULES: Group = { name: "tr", bases: ["roxtra.tradeRules"] };
export const G_COMPLETION: Group = { name: "cp", bases: ["roxtra.completion.v1"] };
export const G_OUTFITS: Group = { name: "of", bases: ["roxtra.outfitRotator", "roxtra.gameOutfits"] };
export const ALL_GROUPS: readonly Group[] = [G_FRIENDS, G_BOOKMARKS, G_DISCOVER, G_EVENTS, G_SEARCH, G_NOTES, G_CATS, G_SERVERS, G_TRADEDATES, G_TRADERULES, G_COMPLETION, G_OUTFITS];

/** The family a base key belongs to; undefined for a key that is not per account. */
export const groupOf = (base: string): Group | undefined => ALL_GROUPS.find((g) => g.bases.includes(base));

/** Moves the legacy unscoped keys of one family to the signed-in user, once (see userScope.migrateUnscoped). */
export const migrateGroup = (area: Area, g: Group, userId: unknown, now = Date.now()): Promise<boolean> =>
  migrateUnscoped(area, g.name, userId, [...g.bases], now);

/** Who the legacy (unscoped) outfit data belongs to. The rotator state remembers the account that pressed Start: that account owns
 *  it (and the per-game map saved next to it), even when somebody else is the first to open a page after the update. With no
 *  such record the signed-in account is the owner, like every other family. Pure. */
export function legacyOutfitOwner(have: Record<string, unknown>, signedIn: unknown): number | null {
  const rot = have[G_OUTFITS.bases[0]] as { userId?: unknown } | undefined;
  return validUserId(rot && typeof rot === "object" ? rot.userId : undefined) ?? validUserId(signedIn);
}

/** The outfits family's one-time migration: moves the old unscoped rotator list and per-game map to their owner (legacyOutfitOwner), never to
 *  a different account that merely visits first. Returns true when it ran. Same marker and rules as migrateGroup. */
export async function migrateOutfits(area: Area, signedIn: unknown, now = Date.now()): Promise<boolean> {
  if (validUserId(signedIn) === null) return false;
  const owner = legacyOutfitOwner(await area.get([...G_OUTFITS.bases]), signedIn);
  return owner === null ? false : migrateUnscoped(area, G_OUTFITS.name, owner, [...G_OUTFITS.bases], now);
}
