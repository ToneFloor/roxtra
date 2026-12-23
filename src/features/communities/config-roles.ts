// Roles: member counts and ids, then permissions side by side, two roles compared, and the report for agents.
import { h } from "../../core";
import { byName, many, number } from "../../core/format";
import { button } from "../../ui";
import { select } from "../../ui/float.shared";
import { emptyState, swap } from "../../ui/flow.shared";
import { checkbox } from "../../ui/forms.shared";
import { table } from "../../ui/list.shared";
import { copy } from "../../ui/toast.shared";
import { permissions, roles as readRoles } from "./api";
import { here, stale, type Tools } from "./config-tabs";
import { counted, csv, day, download } from "./format";
import type { Role } from "./members";
import { countOn, differs, matrix, pair, permsCsv, snapshot, type PermRow, type Perms } from "./roles";
import { sum } from "./games";

const MOST = 40; // roles whose permissions are read, one request each
/** The two roles and the filter. They stay when more permissions are loaded. */
type Chosen = { a: string; b: string; only: boolean };

export async function roles(c: Tools): Promise<HTMLElement> {
  const all = await readRoles(c.life, c.gid), perms = new Map<number, Perms | null>(), asked = all.filter((r) => r.rank > 0).slice(0, MOST), today = () => day(Date.now()), chosen: Chosen = { a: "all", b: "", only: false };
  const copyId = (id: number) => { const b = button({ label: "Copy", kind: "quiet", size: "s", onPress: () => copy(String(id), b) }); return b.el; };
  const grid = table<Role>({ label: "Roles", items: all, key: (r) => String(r.id), rowHeight: 44, signal: c.life.signal, columns: [
    { label: "Rank", width: "72px", num: true, sort: (a, b) => a.rank - b.rank, cell: (r) => String(r.rank) }, { label: "Role", width: "2fr", sort: (a, b) => byName(a.name, b.name), cell: (r) => r.name },
    { label: "Members", width: "110px", num: true, sort: (a, b) => (a.members ?? -1) - (b.members ?? -1), cell: (r) => number(r.members) },
    { label: "Permissions on", width: "130px", num: true, cell: (r) => { const p = perms.get(r.id); return p ? String(countOn(p)) : p === null ? "hidden" : "?"; } },
    { label: "Role ID", width: "1.4fr", cell: (r) => h("span", { style: { display: "flex", alignItems: "center", gap: "8px" } }, String(r.id), copyId(r.id)) }] });
  const total = sum(all.map((r) => r.members)), box = h("div"), said = h("p", { class: "small muted say", role: "status" });
  const get = button({ label: `Load permissions (${many(asked.length, "role")})`, size: "s", onPress: () => { void loadAll(); } });
  get.el.title = "One request per role. Roblox only answers for roles your own role may see.";

  async function loadAll(): Promise<void> {
    get.set({ busy: true }); said.textContent = "";
    let no = await stale(c);
    if (no) { get.set({ busy: false }); said.textContent = no; return; }
    await Promise.all(asked.filter((r) => !perms.has(r.id)).map((r) => permissions(c.life, c.gid, r.id).then((p) => { perms.set(r.id, p); }, () => {}))); // null: hidden, never "none on"
    no = await stale(c); // what was read belongs to whoever was signed in meanwhile
    get.set({ busy: false });
    if (no) { perms.clear(); said.textContent = no; } else { const left = asked.filter((r) => !perms.has(r.id)).length; get.set(left ? { label: `Load the last ${left} again` } : { label: "Permissions loaded", disabled: true }); void swap(box, compare(c, all, perms, chosen)); }
    grid.items(all.map((r) => ({ ...r })));
  }
  const save = button({ label: "Download CSV", size: "s", onPress: () => download(`roxtra-roles-${c.gid}-${today()}.csv`, csv(["Rank", "Role", "Members", "Role ID"], all.map((r) => [r.rank, r.name, r.members, r.id]))) });
  return h("div", null, h("div", { class: "bar mid" }, h("p", { class: "small muted grow" }, `${many(all.length, "role")}, ${counted(total, "member", number)} in total. The counts come from Roblox.`), get.el, save.el), h("div", { class: "scroll" }, grid.el), said, box);
}

function compare(c: Tools, all: readonly Role[], perms: ReadonlyMap<number, Perms | null>, s: Chosen): HTMLElement {
  const read = all.filter((r) => perms.has(r.id)), choices = read.map((r) => ({ value: String(r.id), label: `${r.name} (${r.rank})` }));
  let end = new AbortController();
  const box = h("div"), agent = h("div"), wait = { value: "", label: "Choose a role" };
  // "With" is always picked by hand: another "Compare" clears it, and a role is never offered as its own partner
  const first = select({ label: "Compare", size: "s", value: s.a, choices: [{ value: "all", label: "All roles" }, ...choices], onChange: (v) => { s.a = v; s.b = ""; draw(); } }), second = select({ label: "With", size: "s", value: s.b, choices: [wait], onChange: (v) => { s.b = v; draw(); } });
  const diff = checkbox({ label: "Only differences", checked: s.only, onChange: (on) => { s.only = on; draw(); } });
  const picked = () => pair(all, s.a, s.b), cols = () => (s.a === "all" ? read : picked() ?? read.filter((r) => String(r.id) === s.a));
  const save = button({ label: "Download permissions CSV", size: "s", onPress: () => { const now = cols(); download(`roxtra-role-permissions-${c.gid}-${day(Date.now())}.csv`, permsCsv(now, matrix(now.map((r) => perms.get(r.id) ?? null), s.only))); } });

  function draw(): void {
    second.set({ value: s.b, choices: [wait, ...choices.filter((x) => x.value !== s.a)] }); second.el.hidden = s.a === "all";
    const now = cols(), rows = matrix(now.map((r) => perms.get(r.id) ?? null), s.only), two = picked();
    end.abort(); end = new AbortController();
    const cell = (v: boolean | null | undefined) => h("span", { class: v ? "yes" : "muted" }, v == null ? "?" : v ? "Yes" : "No");
    void swap(box, rows.length ? h("div", { class: "scroll" }, table<PermRow>({ label: "Permissions", items: rows, key: (r) => r.key, rowHeight: 40, scroller: undefined, signal: AbortSignal.any([c.life.signal, end.signal]), columns: [
      { label: "Area", width: "110px", cell: (r) => h("span", { class: "muted" }, r.group) }, { label: "Permission", width: "minmax(170px,1.6fr)", cell: (r) => (two && differs(r) ? h("b", null, r.label) : r.label) },
      ...now.map((r, i) => ({ label: r.name, width: "minmax(84px,1fr)", num: true, cell: (x: PermRow) => cell(x.values[i]) }))] }).el)
      : emptyState({ title: !s.only ? "No permissions to show" : s.a !== "all" && !two ? "Choose a second role" : "No confirmed differences", text: s.only && two ? "A permission Roblox does not show for one of them counts as unknown." : undefined }));
    void swap(agent, two && report(c, two, perms, () => picked()));
  }
  draw();
  return h("div", null, h("h3", { class: "sub" }, "Permissions"), h("div", { class: "bar" }, first.el, second.el, diff.el, h("span", { class: "grow" }), save.el), agent, box);
}

/** The report on the two picked roles: only on a press, only while the same account is signed in, and what is in it is said first. */
function report(c: Tools, two: [Role, Role], perms: ReadonlyMap<number, Perms | null>, now: () => [Role, Role] | null): HTMLElement {
  const [from, to] = two, said = h("span", { role: "status" });
  const still = async () => { const no = await stale(c); if (no) { said.textContent = no; return false; } const p = now(); return p?.[0] === from && p[1] === to; };
  const make = () => snapshot(c.gid, c.me, from, to, perms); // fixed at the press
  const json = button({ label: "Agent JSON", size: "s", onPress: async () => {
    const text = `${JSON.stringify(make(), null, 2)}\n`;
    json.set({ busy: true });
    if (await still()) download(`roxtra-role-compare-${c.gid}-${from.id}-${to.id}-${day(Date.now())}.json`, text, "application/json");
    json.set({ busy: false });
  } });
  const share = button({ label: "Share with MCP", size: "s", onPress: async () => {
    const snap = make();
    share.set({ busy: true }); said.textContent = "Sharing…";
    if (await still()) { const r = await import("../mcp/public").then((m) => m.shareSnapshot(snap)).catch(() => null); said.textContent = r?.ok ? `Shared ${from.name} → ${to.name} with MCP.` : r?.error ?? "Couldn't reach ROXTRA. Reload the page."; }
    else if (here(c) && said.textContent === "Sharing…") said.textContent = "";
    share.set({ busy: false });
  } });
  share.el.hidden = true;
  const about = h("p", { class: "small muted" }, `Saves your user ID, the community ID and both roles (${from.name} → ${to.name}) with every permission Roblox shows you. Missing ones stay unknown. `), more = h("span", { hidden: true }, "Sharing replaces the last report. Any chat with ROXTRA enabled can read it. ");
  about.append(more, said);
  void import("../mcp/public").then((m) => { share.el.hidden = more.hidden = !m.mcpSupported(); }, () => {}); // not in Firefox
  return h("div", { class: "say" }, h("div", { class: "bar mid", style: { marginBottom: "8px" } }, json.el, share.el), about);
}
