// The tabs of the Community tools. Each is its own file and starts working when it is first opened; it stays as it was when the user comes back.
import { h, type Ctx } from "../../core";
import { freshViewer } from "../../core/net";
import { failed, skeleton, swap, tabs } from "../../ui/flow.shared";
import { membership, sorry } from "./api";
import { configSection, type Me } from "./members";
import { configureId } from "./public";

export type Place = {
  readonly page: Ctx;
  /** Ends when the card goes or the page shows another community. */ readonly life: AbortController;
  /** The card's element in the page, for a view that must live outside our root. */ readonly host: HTMLElement;
  readonly gid: number; readonly me: number;
};
export type Tools = Place & { readonly my: Me | null };
/** Still the community on screen? */
export const here = (c: Place): boolean => !c.life.signal.aborted && configureId(location.search) === c.gid;
/** "" while it is still that community and, says Roblox, still that account; else what to tell the user. Asked before anything is trusted, saved or shared under their name. */
export const stale = async (c: Place): Promise<string> => {
  const who = here(c) ? await freshViewer(c.life) : null;
  return who === undefined ? "Roblox couldn't say who is logged in. Try again." : who === c.me && here(c) ? "" : "The logged-in account or page changed. Reload the page, then try again.";
};

const LOAD = {
  members: async (c: Tools) => (await import("./config-members")).members(c),
  roles: async (c: Tools) => (await import("./config-roles")).roles(c),
  audit: async (c: Tools) => (await import("./config-audit")).audit(c),
  revenue: async (c: Tools) => (await import("./config-revenue")).revenue(c),
} as const;
type Tab = keyof typeof LOAD;

export async function tools(at: Place): Promise<HTMLElement> {
  const my = await membership(at.life, at.gid, at.me), c: Tools = { ...at, my }; // null: not allowed, so only what every member may see. No answer is an error, with Try again
  const list = ([["members", "Members", true], ["roles", "Roles", true], ["audit", "Audit log", !!my?.viewAudit], ["revenue", "Revenue analytics", !!my?.money]] as const).filter((t) => t[2]).map(([value, label]) => ({ value, label }));
  const made = new Map<Tab, HTMLElement>(), wanted = (): Tab => list.find((t) => t.value === configSection(location.hash))?.value ?? "members";
  const panel = (v: Tab) => {
    let box = made.get(v);
    if (!box) {
      made.set(v, box = h("div", { "data-tab": v }, skeleton("text", { count: 4 })));
      const mine = box;
      const go = () => { LOAD[v](c).then((el) => { void swap(mine, el); }, (e: unknown) => { void swap(mine, failed(sorry(e, "this tab"), e, () => { void swap(mine, skeleton("text", { count: 4 })); go(); })); }); };
      go();
    }
    return box;
  };
  const bar = tabs<Tab>({ label: "Community tools", value: wanted(), tabs: list, panel });
  at.page.on(navigation, "currententrychange", () => { if (here(c) && list.some((t) => t.value === configSection(location.hash))) bar.set({ value: wanted() }); }, { signal: at.life.signal }); // follows Roblox's own menu
  return bar.el;
}
