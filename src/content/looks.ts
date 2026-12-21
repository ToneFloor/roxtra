// ROXTRA looks (look.*): sets the chosen look on <html> for content/looks.css and draws Home's "Jump back in" banner from the first game
// of Roblox's own first row. Lazy: global.ts imports this only while look.style is not "off". One thumbnail request on Home, nothing else.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import { joinGame } from "../shared/launch";

const root = document.documentElement;
const LIGHT = new Set(["daylight", "block"]);
const PLAY = '<svg width="15" height="17" viewBox="0 0 16 18" fill="currentColor" aria-hidden="true"><path d="M1 1.8v14.4a1 1 0 0 0 1.5.9l12-7.2a1 1 0 0 0 0-1.8L2.5.9A1 1 0 0 0 1 1.8z"/></svg>';
let drawn = false, link: HTMLLinkElement | null = null, wasLight: boolean | null = null;

/** Roblox's body class decides its own light and dark images, so a light look also swaps it, and going back restores it. */
function mode(style: string) {
  const b = document.body;
  if (!b) { addEventListener("DOMContentLoaded", () => mode(root.dataset.rxLook ?? "off"), { once: true }); return; }
  wasLight ??= b.classList.contains("light-theme");
  const light = style === "off" ? wasLight : LIGHT.has(style);
  b.classList.toggle("light-theme", light);
  b.classList.toggle("dark-theme", !light);
}

function apply(s: Settings) {
  const style = String(s["look.style"] ?? "off");
  if (style === "off") {
    for (const k of ["rxLook", "rxAccent", "rxMenu"]) delete root.dataset[k];
    document.querySelector(".rx-lk-hero")?.remove(); drawn = false;
  } else {
    root.dataset.rxLook = style;
    root.dataset.rxAccent = String(s["look.accent"]);
    root.dataset.rxMenu = String(s["look.menu"]);
    if (!link) { link = h("link", { rel: "stylesheet", href: chrome.runtime.getURL("content/looks.css") }); (document.head ?? root).append(link); }
    void current();
    if (s["look.hero"]) void hero(); else { document.querySelector(".rx-lk-hero")?.remove(); drawn = false; }
  }
  mode(style);
}

/** Marks the menu link of this page: Roblox only shows it with a utility class that also means "hover". */
async function current() {
  if (!(await waitFor("#left-navigation-container nav li>a[href]"))) return;
  const uid = document.querySelector<HTMLMetaElement>("meta[name=user-data]")?.dataset.userid;
  const here = location.pathname.replace(/\/$/, "").replace(`/users/${uid}/profile`, "/profile"); // the menu links to /users/profile
  for (const a of document.querySelectorAll<HTMLAnchorElement>("#left-navigation-container nav li:not(:first-child)>a"))
    a.classList.toggle("rx-lk-on", new URL(a.href, location.href).pathname.replace(/\/$/, "").replace(/\/users\/profile$/, "/profile") === here);
}

async function hero() {
  if (drawn || !/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?home\/?$/i.test(location.pathname)) return;
  drawn = true;
  const a = await waitFor<HTMLAnchorElement>(".game-sort-carousel-wrapper .game-card-link[href*='/games/']");
  const box = document.querySelector(".game-home-page-container>div");
  const placeId = Number(/\/games\/(\d+)/.exec(a?.getAttribute("href") ?? "")?.[1] ?? 0);
  if (!a || !box || !placeId || root.dataset.rxLook === undefined) { drawn = false; return; }
  const name = a.querySelector(".game-card-name")?.textContent?.trim() || a.title || "Your last game";
  const universe = Number(a.id) || (await rbx<{ universeId?: number }>(`https://apis.roblox.com/universes/v1/places/${placeId}/universe`, { ttl: 3_600_000 }).catch(() => null))?.universeId || 0;
  const pic = h("img", { alt: "" });
  const play = h("button", { type: "button" }, "Play");
  play.insertAdjacentHTML("afterbegin", PLAY);
  play.addEventListener("click", (e) => { if (e.isTrusted) void joinGame({ kind: "public", placeId }); });
  document.querySelector(".rx-lk-hero")?.remove();
  box.prepend(h("section", { class: "rx-lk-hero", "data-rx": "look-hero", "aria-label": "Jump back in" }, pic,
    h("div", {}, h("p", {}, "Jump back in"), h("h2", {}, name), h("div", { class: "rx-lk-acts" }, play, h("a", { href: `/games/${placeId}/` }, "Details")))));
  if (!universe) return;
  type T = { data?: { thumbnails?: { state?: string; imageUrl?: string }[] }[] };
  const t = await rbx<T>(`https://thumbnails.roblox.com/v1/games/multiget/thumbnails?universeIds=${universe}&countPerUniverse=1&defaults=true&size=768x432&format=Webp&isCircular=false`, { ttl: 600_000 }).catch(() => null);
  const url = t?.data?.[0]?.thumbnails?.find((x) => x.state === "Completed")?.imageUrl;
  if (url && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//.test(url)) pic.src = url; else pic.remove();
}

void loadSettings().then(apply);
watchSettings(apply);
