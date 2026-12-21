// Shared by everything that draws on a profile page: Roblox's markup, the few kit parts we need, category tabs and the sideways row.
// The kit parts come from their own files: the whole kit (64 KB) is more than a profile may cost at its start. See Needs in profile.md.
import type { Ctx } from "../../core";
import { h } from "../../core";
import { ApiError, read } from "../../core/net";
import { icon } from "../../ui/icons";
import { real } from "../../ui/guard";
import { enter, enterAll } from "../../ui/motion/enter";
import { glide } from "../../ui/motion/layout";
import { still } from "../../ui/motion/engine";
import { pageCss } from "../../ui/style";
import { parseInsights, parsePeople, type Insights, type Person } from "./parse";
export { enter, enterAll, icon, pageCss, real, still };

// ── Roblox's markup. A change on their side is an edit here ──
export const CONTENT = ".profile-content", WORN = ".profile-content>.profile-currently-wearing", FRIENDS = ".profile-content>.react-friends-carousel-container";
export const MORE = ".profile-platform-container .more-btn", COUNTS = ".user-profile-header a.radius-circle", USERNAME = ".user-profile-header-info .stylistic-alts-username";
export const ABOUT_HEAD = ".foundation-web-dialog-content .group-description-dialog-body-header";
export const HEADING = "content-emphasis text-heading-small padding-none inline-block";

export const CHEVRON = "M9.5 6.5l5.5 5.5-5.5 5.5";

/** Requests two features share. The request layer sends each once. */
export const insights = (ctx: Ctx, uid: number, kind: "tc_info_boost" | "profile_info_boost"): Promise<Insights> =>
  read(ctx, "https://apis.roblox.com/profile-insights-api/v1/multiProfileInsights", { body: { userIds: [String(uid)], rankingStrategy: kind }, ttl: 300_000, private: true, retry: false, parse: (r) => parseInsights(r, uid) });
export const memberships = (ctx: Ctx, uid: number): Promise<unknown> =>
  read(ctx, `https://groups.roblox.com/v1/users/${uid}/groups/roles?includeLocked=true`, { ttl: 300_000, parse: (r) => r });
/** Real names, also of banned people. An id Roblox does not return is missing; a failed request rejects. */
export async function people(ctx: Ctx, ids: readonly number[]): Promise<Map<number, Person>> {
  const all = [...new Set(ids)], out = new Map<number, Person>();
  for (let i = 0; i < all.length; i += 200) for (const p of await read(ctx, "https://users.roblox.com/v1/users", { body: { userIds: all.slice(i, i + 200), excludeBannedUsers: false }, ttl: 300_000, parse: parsePeople })) out.set(p.id, p);
  return out;
}
export const denied = (e: unknown): boolean => e instanceof ApiError && e.status === 403;

/** Roblox's compact date, in the viewer's language. */
export const dateText = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

const CATS = `
.rx-cats{position:relative;display:flex;gap:4px;overflow-x:auto;scrollbar-width:none;box-shadow:inset 0 -1px var(--rx-line)}
.rx-cats button{flex:none;height:40px;padding:0 12px;border:0;background:none;color:var(--rx-text-muted);font:600 14px/20px var(--rx-font);cursor:pointer;transition:color var(--rx-dur-1) var(--rx-ease)}
.rx-cats button:hover,.rx-cats button[aria-pressed=true]{color:var(--rx-text-strong)}
.rx-cats button:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-3px;border-radius:var(--rx-r1)}
.rx-cats i{position:absolute;pointer-events:none}.rx-cats i::after{content:"";position:absolute;inset:auto 12px 0;height:3px;border-radius:3px 3px 0 0;background:var(--rx-emph)}`;
/** Text tabs with one line under the chosen one, which slides. `pick` runs for a real press only. */
export function categories<T extends string>(label: string, names: readonly T[], first: T, pick: (name: T) => void): { el: HTMLElement; rename(name: T, text: string): void } {
  pageCss(CATS);
  const line = h("i", { "aria-hidden": "true" }), all = new Map(names.map((n) => [n, h("button", { type: "button", "aria-pressed": String(n === first) }, n)]));
  let now = first;
  for (const [n, b] of all) b.addEventListener("click", (e) => {
    if (n === now || !real(e)) return;
    all.get(now)!.setAttribute("aria-pressed", "false"); b.setAttribute("aria-pressed", "true");
    now = n; glide(line, b); b.scrollIntoView({ block: "nearest", inline: "nearest" });
    pick(n);
  });
  const el = h("div", { class: "rx-cats", role: "group", "aria-label": label }, [...all.values()], line);
  new ResizeObserver(() => { line.style.width = ""; if (el.offsetWidth) glide(line, all.get(now)!); }).observe(el); // goes with the element
  return { el, rename(n, text) { const b = all.get(n); if (b) { b.textContent = text; line.style.width = ""; if (el.offsetWidth) glide(line, all.get(now)!); } } };
}

const ROW = `
.rx-wr-scroll{position:relative}
.rx-wr-row{display:flex;gap:12px;overflow-x:auto;scroll-behavior:smooth;scrollbar-width:none}.rx-wr-row::-webkit-scrollbar{display:none}
.rx-wr-scroll .rx-arrow{position:absolute;top:var(--rx-at,56px);z-index:5;display:grid;place-items:center;width:40px;height:40px;padding:0;border:0;border-radius:50%;background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-2);cursor:pointer;transition:opacity var(--rx-dur-2) var(--rx-ease),visibility var(--rx-dur-2),scale var(--rx-dur-1) var(--rx-ease)}
.rx-wr-scroll .rx-arrow[hidden]{display:grid!important;opacity:0;visibility:hidden}.rx-wr-scroll .rx-arrow:active{scale:.94}
.rx-wr-scroll .rx-arrow:focus-visible{outline:2px solid var(--rx-focus);outline-offset:2px}
.rx-prev{left:-20px}.rx-prev svg{transform:scaleX(-1)}.rx-next{right:-20px}
.rx-wr-head{display:flex;align-items:center;gap:12px;margin-bottom:12px;min-height:28px}.rx-wr-head h2{margin:0}
@media(prefers-reduced-motion:reduce){.rx-wr-row{scroll-behavior:auto}}html[data-rx-still] .rx-wr-row{scroll-behavior:auto}`;
/** One row that scrolls sideways, with an arrow on each side while there is more that way. `end`: runs near the right end, to add more. */
export function sideways(row: HTMLElement, end?: () => void): { el: HTMLElement; check(): void } {
  pageCss(ROW);
  row.classList.add("rx-wr-row");
  const arrow = (dir: 1 | -1) => {
    const b = h("button", { type: "button", class: `rx-arrow ${dir < 0 ? "rx-prev" : "rx-next"}`, "aria-label": dir < 0 ? "Scroll left" : "Scroll right", hidden: true }, icon(CHEVRON));
    b.addEventListener("click", () => row.scrollBy({ left: dir * row.clientWidth * 0.8 }));
    return b;
  };
  const prev = arrow(-1), next = arrow(1);
  const check = () => {
    const { scrollLeft: x, clientWidth: w, scrollWidth: all } = row;
    prev.hidden = x < 1; next.hidden = x + w >= all - 1;
    if (end && w && x + w * 2 > all) end();
  };
  row.addEventListener("scroll", check, { passive: true });
  new ResizeObserver(check).observe(row);
  return { el: h("div", { class: "rx-wr-scroll" }, prev, row, next), check };
}

/** A picture that fades in when it is there. */
export function picture(src: Promise<string | null>, o: { alt?: string; class?: string } = {}): HTMLImageElement {
  const img = h("img", { alt: o.alt ?? "", class: o.class, loading: "lazy" });
  void src.then((u) => { if (!u) return; img.src = u; void img.decode().then(() => enter(img, { from: "fade" }), () => {}); }, () => {});
  return img;
}
