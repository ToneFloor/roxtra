// The four windows of "Explore". Read only. Closing one ends its requests.
// Adapted from RoValra (GPL-3.0) src/content/features/profile/{header/avatarDownload,header/donationlink,hiddengames}.js, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Child, type Ctx } from "../../../core";
import { robux } from "../../../core/format";
import { person, thumb } from "../../../core/lookups";
import { download, pages, read, sleep, type Life } from "../../../core/net";
import { button, enter, type Dialog } from "../../../ui";
import { emptyState, segments, skeleton, swap } from "../../../ui/flow.shared";
import { iDownload } from "../../../ui/icons";
import { list } from "../../../ui/list.shared";
import { openDialog } from "../../../ui/window.shared";
import { asAvatar3dError, loadViewer, plainNote } from "../../avatar/public";
import { hiddenPlaces, parseGames, parsePasses, parsePlaces, type Pass } from "../extraParse";
import { obj, rows } from "../parse.shared";
import { picture } from "../row.shared";

const CSS = `.x-pic{display:grid;place-items:center;height:360px;border-radius:var(--rx-r3);background:var(--rx-surface-3);overflow:hidden}.x-pic>img{width:100%;height:100%;object-fit:contain}.x-pic>img:not([src]){display:none}.x-3d{position:relative;height:480px;border-radius:var(--rx-r3);background:var(--rx-surface-3)}.x-3d>p{margin:0;padding:220px 16px 0;text-align:center}
.x-all{display:grid;gap:16px}.x-top{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:40px}.x-top p{margin:0}
.x-row{display:flex;align-items:center;gap:12px;padding:0 8px;border-radius:var(--rx-r2);color:inherit;text-decoration:none;transition:background-color var(--rx-dur-1) var(--rx-ease)}.x-row:hover{background:var(--rx-hover)}.x-row:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px}
.x-row>i{flex:none;width:48px;height:48px;border-radius:var(--rx-r2);background:var(--rx-surface-3);overflow:hidden}.x-row img{display:block;width:100%;height:100%}.x-row img:not([src]){display:none}
.x-row>div{flex:1;min-width:0}.x-row b,.x-row small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.x-row small{font-size:12px;line-height:16px;color:var(--rx-text-muted)}`;

type View = { life: Life; win: Dialog };
const none = (title: string, text?: string) => emptyState({ title, ...text ? { text } : {} });
/** A window that shows grey blocks until `load` has something, and offers another try when Roblox does not answer. */
function show(ctx: Ctx, title: string, load: (v: View) => Promise<Child>, o: { height?: string; actions?: HTMLElement[] } = {}): void {
  const box = h("div", { style: { minHeight: o.height ?? "240px" } }), win = openDialog({ title, css: CSS, body: box, size: "m", ...o.actions ? { actions: o.actions } : {} });
  const view = { win, life: { signal: AbortSignal.any([ctx.signal, win.root.signal]) } };
  ctx.undo(() => win.close());
  const go = () => {
    box.replaceChildren(skeleton("text", { count: 4, height: 48 }));
    load(view).then((kid) => { if (!view.life.signal.aborted) void swap(box, kid, { from: "fade" }); }, () => {
      if (!view.life.signal.aborted) void swap(box, emptyState({ title: "Roblox did not answer", action: button({ label: "Try again", onPress: go }).el }));
    });
  };
  go();
}

/** A picture or model that Roblox may still be drawing. null: it has none. */
async function drawn(life: Life, path: string): Promise<string | null> {
  for (let i = 0; i < 6; i++) {
    if (i) await sleep(life, 1000);
    const r = await read(life, `https://thumbnails.roblox.com/v1/users/${path}`, { maxAge: 0, parse: (v) => obj(v)?.["data"] ? rows(v)[0] ?? null : obj(v) }), url = r?.["imageUrl"];
    if (r?.["state"] === "Completed" && typeof url === "string" && /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//.test(url)) return url;
    if (r?.["state"] !== "Pending") break;
  }
  return null;
}

export const avatar3d = (ctx: Ctx, uid: number): void => show(ctx, "3D avatar", async ({ life }) => {
  const [url, api] = await Promise.all([drawn(life, `avatar-3d?userId=${uid}`), loadViewer()]);
  if (!url) return none("No 3D avatar", "Roblox has no model of this player right now.");
  const box = h("div", { class: "x-3d" });
  void Promise.resolve().then(() => api.mountViewer(life, box, url).ready).catch((e: unknown) => { const err = asAvatar3dError(e); if (!life.signal.aborted) box.replaceChildren(h("p", { class: "muted" }, plainNote(err.kind, err.retryAfter))); });
  return box;
}, { height: "480px" });

// the largest size Roblox draws of each
const SHOTS = { "avatar": ["Full", "720x720"], "avatar-bust": ["Bust", "420x420"], "avatar-headshot": ["Head", "720x720"] } as const;
type Shot = keyof typeof SHOTS;
export function savePicture(ctx: Ctx, uid: number): void {
  let shot: Shot = "avatar", url: string | null = null;
  const save = button({ label: "Save picture", icon: iDownload, kind: "primary", disabled: true, onPress: () => void keep() }), note = h("p", { class: "muted", role: "status", style: { margin: "0", minHeight: "20px" } });
  let keep = async () => {};
  show(ctx, "Avatar picture", async ({ life }) => {
    const frame = h("div", { class: "x-pic" });
    const pick = async (to: Shot) => {
      shot = to; url = null; save.set({ disabled: true }); note.textContent = "";
      const got = await drawn(life, `${to}?userIds=${uid}&size=${SHOTS[to][1]}&format=Png&isCircular=false`).catch(() => null);
      if (shot !== to || life.signal.aborted) return;
      url = got; save.set({ disabled: !got });
      if (!got) note.textContent = "Roblox has no such picture right now.";
      void swap(frame, picture(Promise.resolve(got)), { from: "fade" });
    };
    keep = async () => {
      const from = url, kind = SHOTS[shot][0].toLowerCase();
      if (!from) return;
      save.set({ busy: true });
      try {
        const [bytes, who] = await Promise.all([download(life, from, 20_000_000), person(life, uid).catch(() => null)]), blob = window.URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/png" }));
        h("a", { href: blob, download: `${who?.name ?? uid}_${kind}.png` }).click();
        setTimeout(() => window.URL.revokeObjectURL(blob), 10_000);
        note.textContent = "Saved to your downloads.";
      } catch { note.textContent = "The picture could not be saved."; }
      save.set({ busy: false });
    };
    void pick(shot);
    return h("div", { class: "x-all" }, frame, segments({ label: "Picture", value: shot, choices: (Object.keys(SHOTS) as Shot[]).map((value) => ({ value, label: SHOTS[value][0] })), onChange: (v) => void pick(v) }).el, note);
  }, { height: "452px", actions: [save.el] });
}

/** Everything on the profile's Creations: 10 pages of 50 at most. */
const listed = (life: Life, uid: number) => pages(life, (cursor) => `https://games.roblox.com/v2/users/${uid}/games?accessFilter=2&limit=50&sortOrder=Asc${cursor && `&cursor=${encodeURIComponent(cursor)}`}`, { max: 10, parse: parseGames });
const row = (href: string, icon: Promise<string | null>, name: string, sub?: string, end?: string) => h("a", { class: "x-row", href, target: "_blank", rel: "noopener" }, h("i", null, picture(icon)), h("div", null, h("b", null, name), sub && h("small", null, sub)), end && h("b", { class: "num" }, end));
const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : one.endsWith("s") ? "es" : "s"}`;

const FIRST = 50, AT_ONCE = 5;
export const passes = (ctx: Ctx, uid: number): void => show(ctx, "Passes for sale", async ({ life, win }) => {
  const all = await listed(life, uid), some = all.items.slice(0, FIRST);
  if (all.error) throw all.error;
  if (!some.length) return none("No public experiences");
  const found: Pass[] = [], note = h("p", { class: "muted", role: "status" });
  let up = true, failed = 0, cut = all.items.length > FIRST;
  const sorted = () => [...found].sort((a, b) => (a.price - b.price) * (up ? 1 : -1) || a.name.localeCompare(b.name));
  const table = list<Pass>({ label: "Passes", items: [], key: (p) => String(p.id), rowHeight: 64, scroller: win.body, signal: life.signal,
    row: (p) => row(`https://www.roblox.com/game-pass/${p.id}/-`, p.icon ? thumb(life, "assets", p.icon) : Promise.resolve(null), p.name, p.game, robux(p.price)) });
  const order = segments({ label: "Order", value: "up", choices: [{ value: "up", label: "Cheapest" }, { value: "down", label: "Dearest" }], onChange: (v) => { up = v === "up"; table.items(sorted()); } });
  void (async () => {
    for (let i = 0; i < some.length; i += AT_ONCE) {
      note.textContent = `Looking in ${some.length} experiences…`;
      await Promise.all(some.slice(i, i + AT_ONCE).map((g) => read(life, `https://apis.roblox.com/game-passes/v1/universes/${g.id}/game-passes?pageSize=100&passView=Full`, { parse: (v) => parsePasses(v, g.name) })
        .then((p) => { found.push(...p.items); cut ||= p.more; }, () => { failed++; })));
      if (life.signal.aborted) return;
      table.items(sorted());
    }
    note.textContent = [`${many(found.length, "pass")} on sale.`, cut && "There may be more.", failed && `Roblox did not answer for ${many(failed, "experience")}.`].filter(Boolean).join(" ");
    void enter(note, { from: "fade" });
  })();
  return h("div", { class: "x-all" }, h("div", { class: "x-top" }, note, order.el), table.el);
});

export const hidden = (ctx: Ctx, uid: number): void => show(ctx, "Hidden experiences", async ({ life, win }) => {
  const may = await read(life, `https://inventory.roblox.com/v1/users/${uid}/can-view-inventory`, { maxAge: 300_000, parse: (v) => { const can = obj(v)?.["canView"]; if (typeof can !== "boolean") throw new Error("no answer"); return can; } });
  if (!may) return none("Their inventory is private", "Without it nobody can tell what else they made.");
  const [made, open] = await Promise.all([pages(life, (cursor) => `https://inventory.roblox.com/v1/users/${uid}/places/inventory?cursor=${encodeURIComponent(cursor)}&itemsPerPage=100&placesTab=Created`, { max: 10, parse: parsePlaces }), listed(life, uid)]);
  // with half of what the profile lists, a public one would be called hidden
  if (open.error || made.error) throw open.error ?? made.error;
  if (!open.complete) return none("Too many experiences", "This player has more public ones than ROXTRA can compare.");
  const found = hiddenPlaces(made.items, open.items);
  if (!found.length) return none(made.complete ? "Nothing hidden" : "Nothing hidden so far", made.complete ? "Their profile shows everything they made." : "They made more than ROXTRA can look through.");
  return h("div", { class: "x-all" }, h("p", { class: "muted", style: { margin: "0" } }, `${many(found.length, "experience")} not on their profile.${made.complete ? "" : " There may be more."}`),
    list({ label: "Hidden experiences", items: found, key: (p) => String(p.universe), rowHeight: 64, scroller: win.body, signal: life.signal, row: (p) => row(`https://www.roblox.com/games/${p.place}/-`, thumb(life, "games/icons", p.universe), p.name) }).el);
});
