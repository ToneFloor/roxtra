// The Roblox pages, as path globs ("*" any run, "#" one digit). First match wins. The build turns them into the core's page table and into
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
  transactions: ["/transactions*"],
  pass: ["/game-pass/*", "/library/*"],
  privateServer: ["/private-server/*"],
  search: ["/search/*"],
  banned: ["/banned-users/*", "/request-error*"],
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

let made: RegExp | undefined;
/** `pattern`: rx:features PATTERN, one named group per page. */
export function readPage(url: URL | Location, pattern: string): Page {
  const { pathname } = url, id = Number(/\/(\d+)(?:\/|$)/.exec(pathname)?.[1]);
  const groups = (made ??= new RegExp(pattern, "i")).exec(pathname)?.groups ?? {};
  const name = url.hostname === "create.roblox.com" ? "create" : (Object.keys(groups).find((k) => groups[k]) ?? "other") as PageName;
  // "/my" looks like a language but is not one: "/my/avatar"
  return { name, id: id > 0 && Number.isSafeInteger(id) ? id : null, path: pathname.replace(/^\/(?!my\/)[a-z]{2}(-[a-z]{2})?(?=\/)/i, "") };
}
