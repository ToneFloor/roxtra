// The chosen look on every page: colours, bars, menu and cards. looks.ts has the rules, lookPage.feature.ts what only some pages need.
// The concept, colours and measures: the "Looks" draft (PR #35). Loaded only while a look is chosen.
import { readKeys, watchKeys, type Feature, type Start } from "../../../core";
import { door } from "../door.shared";
import { PACK_CSS_KEY as PACK } from "../pack/stored";
import { lookMode } from "../shapes";
import { sheet } from "../sheet";
import { HERE, lookColours, lookShape } from "./looks";

export const feature: Feature = { on: { id: "look.style", not: "off" }, pages: "*", when: "now" };

const plain = (path: string) => path.replace(/^\/[a-z]{2}(-[a-z]{2})?(?=\/)/i, "").replace(/\/$/, "");
export const start: Start = (ctx) => {
  const put = sheet(ctx, "roxtra-look");
  let pack = !!document.getElementById("roxtra-pack"), newer = false; // the early script has put a worn pack there
  const draw = () => {
    const style = ctx.get("look.style"), closed = ctx.get("bar.sidebarToggle") && ctx.get("bar.sidebarHidden"); // a closed menu keeps no room along the top either
    put((pack ? "" : lookColours(style, ctx.get("theme.accentOn") ? "" : ctx.get("look.accent"))) + lookShape(style, ctx.get("look.menu") === "top" && !closed, ctx.get("bar.sidebarTiny")));
    door.look = lookMode(style); door.wear?.();
  };
  draw();
  ctx.watch(["look.style", "look.accent", "look.menu", "theme.accentOn", "bar.sidebarTiny", "bar.sidebarToggle", "bar.sidebarHidden"], draw);
  const worn = (p: unknown) => { if (pack !== !!p) { pack = !!p; draw(); } };
  ctx.undo(watchKeys([PACK], (c) => { newer = true; worn(c[PACK]); }));
  void readKeys([PACK]).then((g) => { if (!newer && !ctx.signal.aborted) worn(g[PACK]); }, () => {});
  ctx.undo(() => { door.look = ""; door.wear?.(); }); // Roblox's own light or dark comes back

  const me = document.querySelector<HTMLMetaElement>('meta[name="user-data"]')?.dataset["userid"];
  const links = new Set<HTMLAnchorElement>(), mine = (p: string) => plain(p).replace(new RegExp(`^/users/(${me ?? 0}/)?profile$`), "/profile"); // the menu says /users/profile
  const here = (a: HTMLAnchorElement) => { if (mine(new URL(a.href).pathname) === mine(location.pathname)) a.setAttribute(HERE, ""); else a.removeAttribute(HERE); };
  ctx.each<HTMLAnchorElement>("#left-navigation-container nav>ul>li:not(:first-child)>a[href]", (a) => {
    links.add(a); here(a);
    return () => { links.delete(a); a.removeAttribute(HERE); };
  });
  ctx.url(() => links.forEach(here));
};
