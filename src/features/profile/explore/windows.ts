// The four windows behind "Explore" on a profile. They only read. Closing one ends its requests.
import { h, type Ctx } from "../../../core";
import { isDrawing } from "../../../core/again";
import { byName, many, robux } from "../../../core/format";
import { person, thumb } from "../../../core/lookups";
import { download, pages, read, sleep, type Life } from "../../../core/net";
import { button, enter, type Dialog } from "../../../ui";
import { select } from "../../../ui/float.shared";
import { emptyState, failed, segments, skeleton, swap } from "../../../ui/flow.shared";
import { iDownload } from "../../../ui/icons";
import { list as rowsOf } from "../../../ui/list.shared";
import { toast } from "../../../ui/toast.shared";
import { openDialog } from "../../../ui/window.shared";
import { asAvatar3dError, loadViewer, plainNote } from "../../avatar/public";
import { hiddenPlaces, parseGames, parsePasses, parsePlaces, type Pass } from "../extraParse";
import { obj, rows } from "../parse.shared";
import { picture } from "../row.shared";

const CSS = `
.x-3d{position:relative;height:min(60vh,460px)}.x-3d>p{margin:0}
.x-pic{display:grid;place-items:center;height:min(50vh,360px);margin-bottom:12px}.x-pic img{max-width:100%;max-height:min(50vh,360px)}
.x-said{margin:12px 0 0;min-height:20px;color:var(--rx-text-strong)}
.x-top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 12px;margin-bottom:8px}.x-top p{margin:0;color:var(--rx-text-muted)}
.x-row{display:flex;align-items:center;gap:12px;height:100%;border-radius:var(--rx-r2);color:var(--rx-text-muted);text-decoration:none}.x-row:hover b{text-decoration:underline}
.x-row:focus-visible{outline:2px solid var(--rx-focus);outline-offset:-2px}
.x-row>i{flex:none;width:40px;height:40px;border-radius:var(--rx-r1);overflow:hidden;background:var(--rx-surface-2)}.x-row img{width:100%;height:100%;object-fit:cover}.x-row img:not([src]){visibility:hidden}
.x-row>span{flex:1;min-width:0}.x-row :is(b,small){display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.x-row b,.x-row>em{color:var(--rx-text-strong)}.x-row small{font-size:12px}.x-row>em{flex:none;font-style:normal}`;

/** A window with grey lines in it until `load` has something to show. */
function open(ctx: Ctx, title: string, load: (life: Life, box: HTMLElement, win: Dialog) => Promise<unknown>, more: { body?: HTMLElement; actions?: HTMLElement[] } = {}): Life {
  const view = new AbortController(), life: Life = { signal: AbortSignal.any([ctx.signal, view.signal]) }, box = h("div");
  const win = openDialog({ title, css: CSS, body: [box, more.body], actions: more.actions, signal: ctx.signal, onClose: () => view.abort() });
  const go = () => {
    box.replaceChildren(skeleton("text", { count: 6, height: 40 }));
    load(life, box, win).catch((e: unknown) => { if (!life.signal.aborted) void swap(box, failed("Couldn't load this.", e, go)); });
  };
  go();
  return life;
}

const LOOKS = 6; // Roblox draws a picture in a few seconds
/** The address of a picture or model Roblox draws on demand. null: there is none. Still being drawn after all looks: it throws, so the window asks again later. */
async function drawn(life: Life, url: string, row: (v: unknown) => unknown): Promise<string | null> {
  for (let i = 0; i < LOOKS; i++) {
    if (i) await sleep(life, 1000);
    const said = obj(await read(life, url, { maxAge: 0, parse: row })), at = said?.["imageUrl"];
    if (said?.["state"] === "Completed") return typeof at === "string" && /^https:\/\/([a-z0-9-]+\.)*rbxcdn\.com\//i.test(at) ? at : null;
    if (!isDrawing(said?.["state"])) return null;
  }
  throw new Error("Roblox is still drawing it");
}

export function avatar3d(ctx: Ctx, uid: number): void {
  open(ctx, "3D avatar", async (life, box) => {
    const model = await drawn(life, `https://thumbnails.roblox.com/v1/users/avatar-3d?userId=${uid}`, (v) => v);
    if (life.signal.aborted) return;
    if (!model) return swap(box, emptyState({ title: "No 3D avatar", text: "Roblox has no model of this player right now." }));
    const show = async (): Promise<void> => {
      const stage = h("div", { class: "x-3d" });
      box.replaceChildren(stage);
      try {
        const viewer = await loadViewer();
        if (!life.signal.aborted) await viewer.mountViewer(life, stage, model).ready;
      } catch (e) {
        if (life.signal.aborted) return;
        const { kind, retryAfter } = asAvatar3dError(e);
        box.replaceChildren(failed(plainNote(kind, retryAfter), e, () => void show()));
      }
    };
    await show();
  });
}

/** What Roblox calls each picture, and the largest size it draws. */
const SHOTS = { full: ["Full", "avatar", "720x720"], bust: ["Bust", "avatar-bust", "420x420"], head: ["Head", "avatar-headshot", "720x720"] } as const;
type Shot = keyof typeof SHOTS;
const MAX_FILE = 20_000_000;

export function savePicture(ctx: Ctx, uid: number): void {
  let shot: Shot = "full", turn = 0, ready: { shot: Shot; url: string } | null = null;
  const said = h("p", { class: "x-said", role: "status" });
  const save = button({ label: "Save picture", kind: "primary", icon: iDownload, disabled: true, onPress: () => void keep() });
  const pick = segments<Shot>({ label: "Picture", value: shot, choices: (Object.keys(SHOTS) as Shot[]).map((value) => ({ value, label: SHOTS[value][0] })), onChange: (v) => { shot = v; show(); } });
  let show = () => {};
  const life = open(ctx, "Avatar picture", async (life, box) => {
    const frame = h("div", { class: "x-pic" });
    const draw = async () => {
      const mine = ++turn, [, kind, size] = SHOTS[shot], what = shot;
      ready = null; save.set({ disabled: true }); said.textContent = "";
      frame.replaceChildren(skeleton("box", { width: 240, height: 240 }));
      try {
        const url = await drawn(life, `https://thumbnails.roblox.com/v1/users/${kind}?userIds=${uid}&size=${size}&format=Png&isCircular=false`, (v) => rows(v)[0]);
        if (mine !== turn || life.signal.aborted) return;
        if (!url) { frame.replaceChildren(); said.textContent = "Roblox has no such picture right now."; return; }
        const img = h("img", { src: url, alt: `${SHOTS[what][0]} picture of the avatar` });
        frame.replaceChildren(img); void enter(img, { from: "fade" });
        ready = { shot: what, url }; save.set({ disabled: false });
      } catch (e) { if (mine === turn && !life.signal.aborted) frame.replaceChildren(failed("Couldn't load this.", e, () => show())); }
    };
    show = () => void draw();
    box.replaceChildren(frame);
    await draw();
  }, { body: h("div", null, pick.el, said), actions: [save.el] });

  async function keep(): Promise<void> {
    const it = ready, mine = turn;
    if (!it) return;
    save.set({ busy: true }); said.textContent = "";
    let words = "Saved to your downloads.";
    try {
      const [bytes, who] = await Promise.all([download(life, it.url, MAX_FILE), person(life, uid).catch(() => null)]);
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "image/png" }));
      h("a", { href: url, download: `${who?.name ?? uid} avatar (${it.shot}).png` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000); // the browser may still be reading it
    } catch { words = "The picture couldn't be saved."; }
    save.set({ busy: false });
    if (mine === turn) said.textContent = words; else toast({ text: words }); // another picture is shown by now: the line belongs to that one
  }
}

const GAMES_PAGE = 50; // the most Roblox gives; also how many games are looked at for passes: one request each
const AT_ONCE = 4;
const MAX_PAGES = 10;
const publicGames = (life: Life, uid: number, max: number) => pages(life, (cursor) => `https://games.roblox.com/v2/users/${uid}/games?accessFilter=2&limit=${GAMES_PAGE}&sortOrder=Asc${cursor && `&cursor=${encodeURIComponent(cursor)}`}`, { max, parse: parseGames });
const row = (href: string, name: string, icon: Promise<string | null>, under?: string, price?: number) =>
  h("a", { class: "x-row", href, target: "_blank", rel: "noopener" }, h("i", null, picture(icon)), h("span", null, h("b", null, name), under && h("small", null, under)), price !== undefined && h("em", null, robux(price)));

export function passes(ctx: Ctx, uid: number): void {
  open(ctx, "Passes for sale", async (life, box, win) => {
    const games = await publicGames(life, uid, 1);
    if (games.error) throw games.error;
    if (!games.items.length) return swap(box, emptyState({ title: "No public games" }));
    const found = new Map<number, Pass>(), left = [...games.items], n = left.length, said = h("p", { role: "status" }, `Looked in 0 of ${many(n, "game")}`);
    let dearest = false, more = !games.complete, looked = 0, lost = 0, why: unknown;
    const table = rowsOf<Pass>({ label: "Passes for sale", items: [], key: (p) => String(p.id), rowHeight: 56, scroller: win.body, signal: life.signal, row: (p) => row(`https://www.roblox.com/game-pass/${p.id}/-`, p.name, p.icon ? thumb(life, "assets", p.icon) : Promise.resolve(null), p.game, p.price) });
    const draw = () => table.items([...found.values()].sort((a, b) => (dearest ? b.price - a.price : a.price - b.price) || byName(a.name, b.name)));
    const order = select({ label: "Sort", hideLabel: true, size: "s", value: "cheap", choices: [{ value: "cheap", label: "Price: low to high" }, { value: "dear", label: "Price: high to low" }], onChange: (v) => { dearest = v === "dear"; draw(); } });
    await swap(box, [h("div", { class: "x-top" }, said, order.el), table.el]);
    const look = async () => {
      for (let g = left.shift(); g; g = left.shift()) {
        const game = g;
        try {
          const got = await read(life, `https://apis.roblox.com/game-passes/v1/universes/${game.id}/game-passes?pageSize=100&passView=Full`, { maxAge: 300_000, parse: (v) => parsePasses(v, game.name) });
          for (const p of got.items) found.set(p.id, p);
          more ||= got.more;
          if (got.items.length) draw();
        } catch (e) { if (life.signal.aborted) throw e; lost++; why = e; }
        said.textContent = `Looked in ${++looked} of ${many(n, "game")}`;
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, look));
    if (lost === n) throw why; // no answer at all is not "0 passes"
    const say = (first: string) => [first, more && "There may be more.", lost && `Roblox did not answer for ${many(lost, "game")}.`].filter(Boolean).join(" ");
    if (!found.size) return swap(box, emptyState({ title: "No passes for sale", text: say(`Looked in ${games.complete ? "" : "the first "}${many(n, "public game")}.`) }));
    said.textContent = say(`${many(found.size, "pass", "passes")} on sale.`);
  });
}

export function hidden(ctx: Ctx, uid: number): void {
  open(ctx, "Hidden games", async (life, box, win) => {
    const say = (title: string, text: string) => swap(box, emptyState({ title, text }));
    const may = await read(life, `https://inventory.roblox.com/v1/users/${uid}/can-view-inventory`, { private: true, parse: (v) => {
      const yes = obj(v)?.["canView"];
      if (typeof yes !== "boolean") throw new Error("Roblox sent something unexpected");
      return yes;
    } });
    if (!may) return say("Their inventory is private", "Without it nobody can tell what else they made.");
    const [listed, made] = await Promise.all([publicGames(life, uid, MAX_PAGES), pages(life, (cursor) => `https://inventory.roblox.com/v1/users/${uid}/places/inventory?cursor=${encodeURIComponent(cursor)}&itemsPerPage=100&placesTab=Created`, { max: MAX_PAGES, private: true, parse: parsePlaces })]);
    // half of what the profile lists would call a public game hidden
    if (listed.error || made.error) throw listed.error ?? made.error;
    if (!listed.complete) return say("Too many games", "This player has more public ones than ROXTRA can compare.");
    const found = hiddenPlaces(made.items, listed.items);
    if (!found.length) return made.complete ? say("Nothing hidden", "Their profile shows everything they made.") : say("Nothing hidden so far", "They made more than ROXTRA can look through.");
    const table = rowsOf({ label: "Hidden games", items: found, key: (p) => String(p.universe), rowHeight: 56, scroller: win.body, signal: life.signal, row: (p) => row(`https://www.roblox.com/games/${p.place}/-`, p.name, thumb(life, "games/icons", p.universe)) });
    return swap(box, [h("div", { class: "x-top" }, h("p", { role: "status" }, `${many(found.length, "game")} not on their profile.${made.complete ? "" : " There may be more."}`)), table.el]);
  });
}
