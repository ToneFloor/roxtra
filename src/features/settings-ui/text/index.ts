// The settings page's own words, per setting. The area's label, description and keywords stay searchable, and its description stays under
// "Details" unless `more` replaces it. Only the build reads this folder (words.ts): no page carries it as code.
import accounts from "./accounts";
import avatar from "./avatar";
import games from "./games";
import home from "./home";
import items from "./items";
import people from "./people";
import tools from "./tools";

export type Text = {
  readonly title: string;
  /** One sentence, always shown. */
  readonly short: string;
  readonly more?: string;
  /** Account actions only: what using it can change. */
  readonly does?: string;
  /** Shorter names for some choices, by stored value. */
  readonly choices?: Readonly<Record<string, string>>;
};
export const TEXT: Readonly<Record<string, Text>> = { ...avatar, ...games, ...people, ...items, ...home, ...accounts, ...tools };
