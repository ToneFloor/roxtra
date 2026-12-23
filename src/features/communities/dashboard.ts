// The creator dashboard: one window, one owner at a time (you, or a community), with experiences and money. Read-only: nothing in here can write.
import { h, type Ctx } from "../../core";
import { whoIs } from "../../core/net";
import { button, mask } from "../../ui";
import { select } from "../../ui/float.shared";
import { emptyState, failed, skeleton, swap, tabs } from "../../ui/flow.shared";
import type { Choice } from "../../ui/api";
import { openDialog } from "../../ui/window.shared";
import { isAbort, membership, myCommunities, sorry, type Owner } from "./api";
import { ownedFirst, type Mine } from "./list";
import { checked } from "./money";

const AT_ONCE = 25; // roles asked per press, one request each
const CSS = `.bar{display:flex;flex-wrap:wrap;align-items:end;gap:var(--rx-s3);margin-bottom:var(--rx-s3)}.bar .grow{flex:1 1 200px}.say{margin-bottom:var(--rx-s3)!important}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:var(--rx-s2);margin-bottom:var(--rx-s4)}.tile{padding:var(--rx-s3);border-radius:var(--rx-r2);background:var(--rx-surface-2);min-width:0}
.tile b{display:block;font-size:20px;line-height:28px;color:var(--rx-text-strong);font-variant-numeric:tabular-nums;white-space:nowrap}.tile span.small{display:block}
.scroll{max-height:460px;overflow:auto;border-radius:var(--rx-r2);box-shadow:inset 0 0 0 1px var(--rx-line);background:var(--rx-surface-0)}.scroll>.wide{width:max-content;min-width:100%}
.game{display:flex;align-items:center;gap:var(--rx-s2);min-width:0}.game a,.game b{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;font-weight:600;color:var(--rx-text-strong);text-decoration:none}.game a:hover{text-decoration:underline}.game .hub{flex:none;display:inline-flex;color:var(--rx-text-muted)}.game .k-av{border-radius:var(--rx-r1)}
h3.sub{margin:var(--rx-s5) 0 var(--rx-s3)!important}.in{color:var(--rx-pos)}.out{color:var(--rx-neg)}
.rows{display:grid;grid-template-columns:1fr auto;border-radius:var(--rx-r2);box-shadow:inset 0 0 0 1px var(--rx-line)}.rows.tx{grid-template-columns:auto minmax(0,2fr) minmax(0,1fr) auto}.rows>div{display:grid;grid-column:1/-1;grid-template-columns:subgrid;gap:var(--rx-s3);padding:10px 12px}.rows>div+div{box-shadow:inset 0 1px var(--rx-line)}
.rows span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rows span:last-child{text-align:right;font-variant-numeric:tabular-nums}`;

/** What a tab of the window works with. */
export type Desk = {
  readonly page: Ctx;
  /** Ends when another owner is picked or the window closes. */ readonly life: AbortController;
  readonly me: number; readonly owner: Owner; /** For file names. */ readonly label: string;
};
let open = false;

export function show(page: Ctx): void {
  if (open) return;
  open = true;
  const gone = new AbortController(), box = h("div", null, skeleton("text", { count: 1 }), skeleton("box", { height: 260 }));
  const win = openDialog({ title: "Creator dashboard", size: "l", body: box, css: CSS, onClose: () => { open = false; gone.abort(); } });
  page.undo(win.close);
  const go = () => { whoIs(gone).then((me) => { if (!gone.signal.aborted) void swap(box, me ? desk(page, gone, me) : emptyState({ title: "You are logged out", text: "Log in to Roblox to see your creator dashboard." })); },
    (e: unknown) => { if (!gone.signal.aborted) void swap(box, failed("Couldn't check who is logged in.", e, () => { void swap(box, skeleton("box", { height: 260 })); go(); })); }); };
  go();
}

function desk(page: Ctx, gone: AbortController, me: number): HTMLElement {
  const names = new Map<string, string>([["0", "You"]]), box = h("div"), say = h("p", { class: "small muted say", role: "status" });
  let life = new AbortController(), others: Mine[] = [];
  gone.signal.addEventListener("abort", () => life.abort());
  const choices = (): Choice[] => [...names].map(([value, label]) => ({ value, label }));

  const draw = (key: string) => {
    life.abort(); life = new AbortController();
    const at: Desk = { page, life, me, owner: key === "0" ? { type: "user", id: me } : { type: "group", id: Number(key) }, label: key === "0" ? "you" : names.get(key) ?? key }, made = new Map<string, HTMLElement>();
    const load = { games: async (again: () => void) => (await import("./dashboard-games")).games(at, again), money: async () => (await import("./dashboard-money")).money(at) } as const;
    void swap(box, tabs<keyof typeof load>({ label: "Dashboard", value: "games", tabs: [{ value: "games", label: "Games" }, { value: "money", label: "Money" }], panel: (v) => {
      let el = made.get(v);
      if (!el) {
        const mine = el = h("div", { "data-tab": v }, skeleton("box", { height: 72 }), skeleton("text", { count: 4 }));
        made.set(v, mine);
        const again = () => { void swap(mine, skeleton("text", { count: 4 })); go(); };
        const go = () => { load[v](again).then((x) => { void swap(mine, x); }, (e: unknown) => { if (!isAbort(e)) void swap(mine, failed(sorry(e, `the ${v}`), e, again)); }); };
        go();
      }
      return el;
    } }).el);
  };

  const pick = select({ label: "Owner", value: "0", choices: choices(), onChange: draw });
  const more = button({ label: "Find more communities", onPress: () => { void find(); } });
  more.el.title = `Checks whether your role may see the money of your other communities, ${AT_ONCE} at a time`;
  more.el.hidden = true;
  const add = (g: Mine) => { names.set(String(g.id), g.name); pick.set({ choices: choices() }); };

  /** One request each. A check that failed is neither yes nor no: it stays on the list and is asked again next time. */
  async function find(): Promise<void> {
    more.set({ busy: true });
    const now = others.slice(0, AT_ONCE), failed: Mine[] = [];
    let found = 0;
    for (const g of now) {
      try { if ((await membership(gone, g.id, me))?.money) { found++; add(g); } }
      catch (e) { if (isAbort(e)) return; failed.push(g); }
    }
    others = [...others.slice(now.length), ...failed];
    more.set({ busy: false, label: "Check the rest" }); more.el.hidden = !others.length;
    say.textContent = checked(now.length, found, failed.length, others.length - failed.length);
  }

  const lost = h("div"), load = () => { lost.replaceChildren(); myCommunities(gone, me).then((all) => {
    for (const g of ownedFirst(all.values())) if (g.owned) add(g); else others.push(g);
    more.el.hidden = !others.length;
  }, (e: unknown) => { if (!isAbort(e)) lost.replaceChildren(h("div", { class: "say" }, failed(`Your communities are missing here. ${sorry(e, "them")}`, e, load))); }); };
  load();
  draw("0");
  return h("div", null, h("div", { class: "bar" }, h("div", { class: "grow" }, mask(pick.el, "groups")), more.el), lost, say, box);
}
