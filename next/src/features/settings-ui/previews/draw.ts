// Small building blocks of the examples, and who appears in them: the viewer, or the bundled sample. Everybody else is a blank placeholder.
import { h } from "../../../ui/dom";
import type { AccountData, BadgeRow, Game, Group } from "./data";

export { h };
export type Bit = Node | string | null | false;
export const plate = (...parts: Bit[]) => h("div", { class: "sample" }, ...parts);
export const line = (...parts: Bit[]) => h("div", { class: "s-line" }, ...parts);
export const note = (text: string) => h("span", { class: "s-note" }, text);
export const pair = (left: string, right: string) => line(h("b", null, left), note(right));
export const foot = (...parts: Bit[]) => h("div", { class: "s-foot" }, ...parts);
export const robux = (n: number) => `${n.toLocaleString("en-US")} R$`;

const NS = "http://www.w3.org/2000/svg";
const PATHS = {
  play: "M8 5.5l10.5 6.5L8 18.5z", dice: "M6 5h12a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9 9v.1M15 15v.1M12 12v.1", down: "M7 10l5 5 5-5", check: "M5.5 12.5l4 4 9-9.5",
  search: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.5 15.5L20 20", star: "M12 4l2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z", plus: "M4 7h11M4 12h7M4 17h7M17 12v7M13.5 15.5h7", close: "M7 7l10 10M17 7L7 17",
  info: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11.5v4.5M12 8v.2", home: "M4.5 11L12 4.5l7.5 6.5v8.5h-5v-5h-5v5h-5z", person: "M12 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM5.5 20c0-3.6 2.7-6 6.5-6s6.5 2.4 6.5 6",
  people: "M9 5.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3.5 19c0-3 2.3-5 5.5-5s5.5 2 5.5 5M15.5 5.8a3 3 0 0 1 0 5.4M17.5 14.3c1.9.7 3 2.4 3 4.7", right: "M10 7l5 5-5 5",
} as const;
export function svg(box: string, tag: "path" | "polyline", attrs: Record<string, string>): SVGSVGElement {
  const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, tag);
  s.setAttribute("viewBox", box); s.setAttribute("aria-hidden", "true");
  for (const [k, v] of Object.entries(attrs)) p.setAttribute(k, v);
  s.append(p);
  return s;
}
export function icon(name: keyof typeof PATHS, size = 16): SVGSVGElement {
  const s = svg("0 0 24 24", "path", { d: PATHS[name] });
  s.setAttribute("width", String(size)); s.setAttribute("height", String(size)); s.classList.add("s-ic");
  return s;
}

// Roblox's own blank avatar: a placeholder person, never a real or an invented one.
const BLANK = "data:image/svg+xml," + encodeURIComponent(`<svg xmlns="${NS}" viewBox="0 0 64 64"><g fill="#a3a2a5"><rect x="22" y="6" width="20" height="19" rx="5"/><rect x="20" y="27" width="24" height="22" rx="2"/><rect x="10" y="27" width="9" height="22" rx="2"/><rect x="45" y="27" width="9" height="22" rx="2"/><rect x="20" y="50" width="11" height="14" rx="2"/><rect x="33" y="50" width="11" height="14" rx="2"/></g><g fill="#3d3e42"><circle cx="28" cy="14" r="1.6"/><circle cx="36" cy="14" r="1.6"/></g><path d="M27 18.5q5 3.5 10 0" fill="none" stroke="#3d3e42" stroke-width="1.4" stroke-linecap="round"/></svg>`);
export const blank = (alt: string) => h("img", { src: BLANK, alt, class: "round" });
export const OTHERS = [{ display: "John Doe", name: "johndoe" }, { display: "Bob", name: "bob" }, { display: "Jane Doe", name: "janedoe" }] as const;

const NAMES = ["Milo", "Red beanie", "Studio headphones", "Graphite hoodie", "Cargo pants", "Smile", "Right sneaker", "Left sneaker", "Trail pack"] as const;
const SET = [[1, 65], [2, 95], [8, 125], [3, 5], [4, 5], [5, 0], [6, 50], [7, 50]] as const;
export type Thing = { readonly img: string | null; readonly name: string; readonly price: number | null };
export type You = { readonly display: string; readonly name: string; readonly head: string | null; readonly body: string | null; readonly type: string; readonly colors: readonly string[] | null; readonly items: readonly Thing[]; readonly total: number };

/** Everything a scene may ask. A sample picture is null until `pictures` are loaded; `wait` true: the account's own data is on its way. */
export type Cast = { readonly wait: boolean; you(): You; game(): Game; badges(): readonly BadgeRow[] | null; group(): Group | null; pic(src: string | null, alt: string): HTMLElement; sample(i: number): string | null };

export function cast(data: AccountData | null, pictures: () => readonly string[] | null): Cast {
  let wait = false;
  const ask = <K extends "me" | "game" | "badges" | "group">(key: K) => { const v = data?.get(key) ?? null; if (v === "wait") wait = true; return v === "wait" ? null : v; };
  const sample = (i: number) => pictures()?.[i] ?? null;
  return {
    get wait() { return wait; }, sample,
    // the frame stands before its picture arrives, so nothing moves
    pic: (src, alt) => src ? h("img", { src, alt, decoding: "async", referrerpolicy: "no-referrer" }) : h("span", { class: "s-pic", role: "img", "aria-label": alt }),
    you() {
      const m = ask("me") as Exclude<ReturnType<AccountData["get"]>, "wait"> as import("./data").Me | null;
      if (m) return m;
      return { display: NAMES[0], name: "miloblocks", head: sample(0), body: sample(0), type: "R6", colors: null, total: 8, items: SET.map(([i, price]) => ({ img: sample(i), name: NAMES[i], price })) };
    },
    game: () => (ask("game") as Game | null) ?? { id: 0, name: "Mountain Rescue", icon: sample(0), playing: 2431, visits: 1_549_267, favorites: 36_210, liked: 94, maxPlayers: 20, updated: Date.now() - 12 * 60_000 },
    badges: () => ask("badges") as readonly BadgeRow[] | null,
    group: () => ask("group") as Group | null,
  };
}
