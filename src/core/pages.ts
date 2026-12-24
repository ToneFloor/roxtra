// The Roblox pages, as path globs ("*" any run, "#" one digit). First match wins. The build turns them into
// manifest patterns for early scripts, always with the language prefix (/de/games/1, /pt-br/home) allowed.
export const PAGES = {
  home: ["/home*"],
  game: ["/games/*"],
  item: ["/catalog/#*"],
  bundle: ["/bundles/*"],
  catalog: ["/catalog", "/catalog/"],
  profile: ["/users/*/profile*"],
  friends: ["/users/friends*", "/users/*/friends*"],
  inventory: ["/users/*inventory*", "/users/*/favorites*"], // also without a number: your own, where Roblox's menu leads
  communities: ["/communities*", "/groups*"],
  avatar: ["/my/avatar*"],
  account: ["/my/account*"],
  charts: ["/charts*", "/discover*"],
  trades: ["/trades*"],
  tradeWith: ["/users/*/trade", "/users/*/trade/*"],
  transactions: ["/transactions*"],
  pass: ["/game-pass/*", "/library/*"],
  privateServer: ["/private-server/*"],
  search: ["/search/*"],
  banned: ["/banned-users/*", "/request-error*"],
  plus: ["/plus", "/plus/*"],
} as const satisfies Record<string, readonly string[]>;

/** "other": any other www.roblox.com page. "create": create.roblox.com. */
export type PageName = keyof typeof PAGES | "other" | "create";

export type Page = {
  readonly name: PageName;
  /** The first number in the path: place, item, user or community id. */
  readonly id: number | null;
  /** The path without the language prefix. */
  readonly path: string;
};

/** Does a whole path fit a glob? Nearly all globs are a plain beginning, so no page builds a pattern for all of them. */
const fits = (path: string, glob: string): boolean => {
  const start = glob.split(/[*#]/, 1)[0]!;
  return path.startsWith(start) && (glob === start + "*" || (glob === start ? path === start : new RegExp(`^${glob.replace(/\*/g, ".*").replace(/#/g, "\\d")}$`).test(path)));
};
// "/my" looks like a language, but "/my/avatar" is a page
const bare = (path: string): string => path.replace(/^\/(?!my\/)[a-z]{2}(-[a-z]{2})?(?=\/)/i, ""), idIn = (path: string): string | undefined => /\/(\d+)(?:\/|$)/.exec(path)?.[1];
export function readPage(url: URL | Location): Page {
  const id = Number(idIn(url.pathname)), path = bare(url.pathname), low = path.toLowerCase();
  const find = (p: string) => (Object.keys(PAGES) as (keyof typeof PAGES)[]).find((k) => PAGES[k].some((g) => fits(p, g)));
  const name = url.hostname === "create.roblox.com" ? "create" : find(low) ?? find(low.replace(/^\/my(?=\/)/, "")) ?? "other"; // or a language after all
  return { name, id: id > 0 && Number.isSafeInteger(id) ? id : null, path };
}

/** The user went to another page, or to another tab of it. The query says nothing: filters live there. Without PAGES: every menu would bring that list along. */
export function elsewhere({ from, navigationType }: NavigationCurrentEntryChangeEvent): boolean {
  const path = (u: URL | Location) => bare(u.pathname).replace(/\/$/, ""), tab = (u: URL | Location) => u.hash.replace(/^[#!/]+/, ""); // Roblox makes "#x" into "#!#x", as a step of its own
  const was = new URL(from.url!), a = path(was), b = path(location), id = idIn(b);
  if (idIn(a) !== id || (!id && a !== b)) return true;
  if (navigationType === "replace") return false; // Roblox tidies its own address, up to seconds after it loaded: the item's name, the first tab
  return tab(was) !== tab(location) || !b.startsWith(a); // /games/1 and /games/1/Name are one, /users/1/inventory and /users/1/favorites are two
}
