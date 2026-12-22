// What other areas may use of the settings area. Nothing runs on import and it brings no UI kit along: hand yours to accountBar.
// accounts: SETTINGS_TAB and nextMenuIndex for the gear menu, pageHead. servers: accountBar and pageHead for the Playtime page.
import { h, hides, type Part, watchSettings } from "../../core";
import type { Badge, Select } from "../../ui/api";

/** Roblox's settings router rewrites a hash it does not know, so the way in is a query, which it ignores. The header reads and removes it. */
export const SETTINGS_TAB = "https://www.roblox.com/my/account?roxtra=settings";

/** Arrow keys in a menu of `len` items, around the ends. `cur` is -1 when no item has the focus. null: not one of our keys. */
export function nextMenuIndex(len: number, cur: number, key: string): number | null {
  if (len <= 0) return null;
  if (key === "Home") return 0;
  if (key === "End") return len - 1;
  if (key === "ArrowDown") return (cur + 1) % len;
  if (key === "ArrowUp") return cur < 0 ? len - 1 : (cur - 1 + len) % len;
  return null;
}

/** The top of ROXTRA's own pages: title, one line, a quiet link, and a small menu after it. The last one's text or icon ends on the content's edge. */
export const pageHead = (title: string, line: string, link: HTMLElement, menu?: HTMLElement): HTMLElement =>
  h("header", { style: { display: "flex", alignItems: "start", justifyContent: "space-between", gap: "16px" } }, h("div", null, h("h1", null, title), h("p", { class: "muted", style: { marginTop: "4px" } }, line)),
    h("div", { style: { display: "flex", flex: "none", gap: "8px", marginInlineEnd: menu ? "-10px" : "-16px" } }, link, menu));

export type Person = { readonly n: string; readonly u: string };
/** "Paw (@pawtester)", or "User 7" when the name is not known. An empty name counts as not known. */
export function personLabel(id: number, names: Readonly<Record<string, Person>>): string {
  const p = names[id], name = p?.n || p?.u;
  return !name ? `User ${id}` : p!.u && p!.u !== name ? `${name} (@${p!.u})` : name;
}
export type AccountBar = {
  /** The accounts with data on this computer, plus the one signed in now. */
  readonly ids: readonly number[];
  readonly names: Readonly<Record<string, Person>>;
  /** null: nobody is signed in. */
  readonly signedIn: number | null;
  readonly viewing: number | null;
  /** "playtime", "activity". */
  readonly what: string;
  onPick(id: number): void;
};
/** One line under the picker: whose data this is, and what is recorded now. */
export function accountNote({ ids, signedIn, viewing, what }: Pick<AccountBar, "ids" | "signedIn" | "viewing" | "what">): string {
  if (signedIn === null) return `Not signed in to Roblox in this browser, so no ${what} is recorded now. You can still look at ${ids.length ? "the data saved on this computer" : "saved data once there is some"}.`;
  if (viewing === null) return `No ${what} is saved on this computer yet.`;
  if (viewing !== signedIn) return `This is another account's ${what}, saved only on this computer.`;
  return `Each Roblox account keeps its own ${what} on this computer.`;
}
/** "Whose data am I looking at", for ROXTRA's own pages. Always shown, so it is clear whose data it is even with one account. Streamer mode
 *  hides the names: draw it again when that setting changes. */
export function accountBar(kit: { select: Select; badge: Badge }, o: AccountBar): HTMLElement {
  const none = !o.ids.length;
  const pick = kit.select({
    label: "Showing data for", disabled: none, value: String(o.viewing ?? ""),
    choices: none ? [{ value: "", label: "No account" }] : o.ids.map((id, i) => ({ value: String(id), label: (hides("ownName") ? `Account ${i + 1}` : personLabel(id, o.names)) + (id === o.signedIn ? " (signed in now)" : "") })),
    onChange: (v) => { const id = Number(v); if (o.ids.includes(id)) o.onPick(id); },
  }).el;
  pick.id = "vu-select";
  const other = o.viewing !== null && o.signedIn !== null && o.viewing !== o.signedIn;
  return h("section", { id: "vu-bar", style: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 16px" } }, pick,
    other && kit.badge("Not the signed-in account", { tone: "warn" }), h("p", { class: "muted small", style: { flex: "1 1 260px" } }, accountNote(o)));
}
/** The accounts with data under keys that start with `prefix` ("rx.pt."), their names, and who is signed in now. For ROXTRA's own pages. */
export const accountsWithData = async (life: { readonly signal: AbortSignal }, prefix: string): Promise<import("./people").Accounts> => (await import("./people")).accountsWithData(life, prefix);
/** Streamer mode on ROXTRA's own pages: makes the kit's `mask(el, part)` work there for these parts, now and after every change. */
export function maskOwnPage(parts: readonly Part[]): void {
  const draw = () => { for (const p of parts) document.documentElement.style.setProperty(`--rx-mask-${p}`, hides(p) ? "blur(9px)" : "none"); };
  watchSettings(draw); draw();
}
