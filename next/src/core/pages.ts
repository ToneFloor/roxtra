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
  inventory: ["/users/*/inventory*", "/users/*/favorites*"],
  communities: ["/communities*", "/groups*"],
  avatar: ["/my/avatar*"],
  account: ["/my/account*"],
  messages: ["/my/messages*"],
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
export function readPage(url: URL | Location): Page {
  const { pathname } = url, id = Number(/\/(\d+)(?:\/|$)/.exec(pathname)?.[1]);
  // "/my" looks like a language, but "/my/avatar" is a page
  const path = pathname.replace(/^\/(?!my\/)[a-z]{2}(-[a-z]{2})?(?=\/)/i, ""), low = path.toLowerCase();
  const find = (p: string) => (Object.keys(PAGES) as (keyof typeof PAGES)[]).find((k) => PAGES[k].some((g) => fits(p, g)));
  const name = url.hostname === "create.roblox.com" ? "create" : find(low) ?? find(low.replace(/^\/my(?=\/)/, "")) ?? "other"; // or a language after all
  return { name, id: id > 0 && Number.isSafeInteger(id) ? id : null, path };
}
