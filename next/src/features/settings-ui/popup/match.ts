// Which settings belong to the Roblox page in the current tab. Pure.
export type PageSwitch = { readonly id: string; readonly title: string; /** "/games", "/my/avatar": the start of the path. */ readonly page: string; readonly on: boolean };

/** The ways one address can be written: as it is, and by the name its settings use. */
function paths(url: string): string[] {
  if (!URL.canParse(url)) return [];
  const u = new URL(url);
  if (u.origin !== "https://www.roblox.com") return [];
  const path = u.pathname.toLowerCase().replace(/^\/(?!my\/)[a-z]{2}(?:-[a-z]+)?\//, "/"); // "/de/games": the language does not matter
  // Only the route counts. A game or community may itself be called "home".
  return [path, path.replace(/^\/users\/(?:\d+\/)?/, "/").replace(/^\/groups\b/, "/communities").replace(/^\/discover\b/, "/charts")];
}
export function switchesFor(url: string, all: readonly PageSwitch[]): PageSwitch[] {
  const at = paths(url);
  return all.filter((o) => at.some((p) => p === o.page || p.startsWith(o.page + "/")));
}
