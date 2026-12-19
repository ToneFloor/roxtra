// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-172.js:13784-13860 (Configure section list and which permission opens each section). Request shapes via shared/groupadmin.ts.
// Community Configure page tools (/communities/configure?id=N): lazy ES module, built as content/groupconfig-ui.js, imported by
// content/groupextras.ts when option `groups.configTools` is on. One native section ("Community tools") below Roblox's Configure content with
// tabs that follow Roblox's own sections (#!/members, #!/roles, #!/auditLog, #!/revenue/...): Members (role filter, search,
// last online, CSV, and bulk role change / exile), Roles (member counts, ids, permission matrix and compare), Audit log (filter,
// search, CSV) and Revenue analytics (shared/revenueView.ts). Nothing loads until the section is opened; it stays closed by default.
// STATE-CHANGING: only bulk role change (PATCH groups/v1/groups/{id}/users/{userId}) and bulk exile (DELETE same path). Both need
// option `groups.configBulk` (default off) AND the "Enable bulk actions" tick on the page (unticked on every load), then a confirm
// dialog naming the exact count; one request at a time (BULK_DELAY_MS apart), 429 back-off, a Stop button, account re-checked
// before every write. planBulk (shared/groupadmin.ts) never lets an action reach you, the owner, or anyone at or above your rank.
import type { Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { ApiError, rbx } from "../shared/api";
import { freshViewerId, viewerId } from "../shared/session";
import { readMine, writeMine } from "../shared/userData";
import { sectionHead } from "../shared/sectionHead";
import { confirmDialog } from "../shared/confirm";
import { runBulkUnfriend as runSequential } from "../shared/friends";
import { day, full, parseRevenue } from "../shared/creator";
import { csvCell } from "../shared/transactions";
import { groupFunds, groupRevenue, orHidden } from "../shared/creatorApi";
import { revenueView, download, type Page } from "../shared/revenueView";
import { MCP_SHARE, mcpSupported, type McpStatus } from "../shared/mcp";
import {
  AUDIT_TYPES, BULK_DELAY_MS, BULK_MAX, assignableRoles, auditCounts, auditCsv, auditLabel, configSection, configureId, filterAudit, filterMembers,
  comparePair, flattenPerms, membersCsv, roleSnapshot, mergeMembers, parseAudit, parseLastOnline, parseMe, parseMembers, parseRoles, permCount, permMatrix, permsCsv, planBulk,
  type AuditRow, type BulkAction, type Me, type Member, type Role,
} from "../shared/groupadmin";

const G = "https://groups.roblox.com/v1/groups";
const K_OPEN = "rx.groups.cfgOpen";
const DRAW_MAX = 200;        // member rows drawn at once (CSV has all loaded rows)
const MEMBER_PAGES = 100;    // "Load all" stops at 10,000 members
const AUDIT_PAGES = 10;      // "Load 1,000" for the audit log
const PERM_ROLES = 40;       // roles whose permissions are read (one GET each)

const CSS = `
#rx-gc{clear:both;margin:24px 0;font:14px/1.4 var(--rx-font);color:var(--rx-text)}
.rx-gc-jump{display:inline-flex;align-items:center;gap:6px;height:28px;margin:0 0 0 12px;padding:0 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:var(--rx-text-strong);font:600 12px/1 var(--rx-font);cursor:pointer;white-space:nowrap;vertical-align:middle}
.rx-gc-jump:hover{background:var(--rx-hover)}
#rx-gc *{box-sizing:border-box}
#rx-gc [hidden]{display:none!important}
#rx-gc .rx-gc-card{border:1px solid var(--rx-line);border-radius:var(--rx-r3);background:var(--rx-surface-1);overflow:hidden}
#rx-gc .rx-gc-tabs{display:flex;gap:4px;align-items:flex-end;padding:0 16px;box-shadow:inset 0 -1px 0 var(--rx-line);overflow-x:auto;overflow-y:hidden;scrollbar-width:none}
#rx-gc .rx-gc-tabs::-webkit-scrollbar{display:none}
#rx-gc .rx-gc-card.rx-gc-shut .rx-gc-tabs{box-shadow:none}
#rx-gc .rx-gc-tab{flex:none;border:0;background:transparent;color:var(--rx-text-muted);font:600 14px/1 var(--rx-font);padding:12px 12px 12px;cursor:pointer;border-bottom:2px solid transparent;white-space:nowrap}
#rx-gc .rx-gc-tab:hover{color:var(--rx-text-strong);background:var(--rx-hover)}
#rx-gc .rx-gc-tab[aria-selected=true]{color:var(--rx-text-strong);border-bottom-color:var(--rx-emph)}
#rx-gc .rx-gc-body{padding:16px}
#rx-gc .rx-gc-body[hidden]{display:none}
#rx-gc .rx-gc-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 12px}
#rx-gc .rx-gc-sp{flex:1 1 auto}
#rx-gc input[type=search],#rx-gc input[type=date],#rx-gc select{height:32px;padding:0 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:var(--rx-text-strong);font:inherit;font-size:13px;min-width:0}
#rx-gc input[type=search]{flex:1 1 200px}
#rx-gc .rx-gc-btn{display:inline-flex;align-items:center;gap:6px;height:32px;padding:0 12px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:var(--rx-text-strong);font:600 13px/1 var(--rx-font);cursor:pointer;white-space:nowrap}
#rx-gc .rx-gc-btn:hover{background:var(--rx-hover)}
#rx-gc .rx-gc-btn:disabled{opacity:.45;cursor:default}
#rx-gc .rx-gc-btn.rx-gc-danger{border-color:var(--rx-neg);color:var(--rx-neg)}
#rx-gc .rx-gc-note{font-size:12px;color:var(--rx-text-muted);margin:0 0 8px}
#rx-gc .rx-gc-msg{color:var(--rx-text-muted);padding:16px 0;text-align:center}
#rx-gc .rx-gc-scroll{overflow:auto;max-height:560px;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-0)}
#rx-gc table{width:100%;border-collapse:collapse;font-size:13px}
#rx-gc th{position:sticky;top:0;z-index:1;background:var(--rx-surface-0);text-align:left;font-weight:600;color:var(--rx-text-muted);padding:8px 10px;border-bottom:1px solid var(--rx-line);white-space:nowrap}
#rx-gc td{padding:6px 10px;border-bottom:1px solid var(--rx-line);vertical-align:middle}
#rx-gc tbody tr:hover{background:var(--rx-hover)}
#rx-gc tr:last-child td{border-bottom:0}
#rx-gc .rx-n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
#rx-gc .rx-gc-user{display:flex;align-items:center;gap:8px;min-width:180px}
#rx-gc .rx-gc-user img,#rx-gc .rx-gc-user .rx-gc-ph{width:28px;height:28px;border-radius:50%;background:var(--rx-surface-3);flex:none}
#rx-gc .rx-gc-user a{color:var(--rx-text-strong);font-weight:600;text-decoration:none}
#rx-gc .rx-gc-user a:hover{text-decoration:underline}
#rx-gc .rx-gc-sub{color:var(--rx-text-muted);font-size:12px}
#rx-gc .rx-gc-bulk{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 12px;margin:0 0 12px;border:1px solid var(--rx-line);border-radius:var(--rx-r2);background:var(--rx-surface-0)}
#rx-gc .rx-gc-bulk label{display:inline-flex;align-items:center;gap:6px;font-weight:600;cursor:pointer}
#rx-gc .rx-gc-prog{display:flex;align-items:center;gap:8px;font-weight:600}
#rx-gc .rx-gc-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 10px}
#rx-gc .rx-gc-chips .rx-chip{height:24px;padding:0 10px;border-radius:var(--rx-pill);border:1px solid var(--rx-line);font-size:12px;color:var(--rx-text);background:transparent;cursor:pointer}
#rx-gc .rx-gc-chips .rx-chip:hover{background:var(--rx-hover)}
#rx-gc .rx-gc-yes{color:var(--rx-pos);font-weight:700}
#rx-gc .rx-gc-no{color:var(--rx-text-muted)}
#rx-gc .rx-gc-diff td{background:var(--rx-warn-soft)}
#rx-gc .rx-gc-copy{border:0;background:none;color:var(--rx-text-muted);cursor:pointer;font:inherit;font-size:12px;text-decoration:underline;padding:0 4px}
#rx-gc .rx-gc-details{max-width:520px;white-space:normal;word-break:break-word;color:var(--rx-text)}
`;

const msg = (t: string) => h("div", { class: "rx-gc-msg", role: "status" }, t);
const errText = (e: unknown) => e instanceof ApiError
  ? e.status === 401 || e.status === 403 ? "Your role cannot see this." : e.status === 429 ? "Roblox is rate limiting this. Try again in a minute." : `Roblox returned an error (${e.status}).`
  : "Could not load this from Roblox.";
const sel = (label: string, opts: [string, string][], v: string, on: (v: string) => void) => {
  const s = h("select", { "aria-label": label }, ...opts.map(([k, l]) => h("option", { value: k }, l)));
  s.value = v; s.addEventListener("change", () => on(s.value));
  return s;
};
const btn = (label: string, onclick: (e: MouseEvent) => void, cls = "") => h("button", { type: "button", class: `rx-gc-btn ${cls}`.trim(), onclick }, label);
const when = (ms: number) => { const d = new Date(ms); return `${day(ms)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const plural = (n: number, one: string, many = one + "s") => `${full(n)} ${n === 1 ? one : many}`;
const cur = (c: string) => (c ? `&cursor=${encodeURIComponent(c)}` : "");

type Ctx = { gid: number; uid: number; me: Me | null; s: Settings; roles: () => Promise<Role[]> };

// ── Members ─────────────────────────────────────────────────────────────────
function membersTab(c: Ctx): HTMLElement {
  const root = h("div");
  let roles: Role[] = [], all: Member[] = [], cursor: string | null = "", roleId = 0, busy = false, stopped = false, gen = 0;
  const last = new Map<number, string>();
  const heads = new Map<number, string>();
  const picked = new Set<number>();
  const search = h("input", { type: "search", placeholder: "Search loaded members (name, username or id)", "aria-label": "Search members" });
  search.addEventListener("input", () => draw());
  const roleBox = h("span");
  const info = h("p", { class: "rx-gc-note" });
  const tbody = h("tbody");
  const more = btn("Load more", () => void load(1));
  const loadAll = btn(`Load all (up to ${full(MEMBER_PAGES * 100)})`, () => void load(MEMBER_PAGES));
  const stopBtn = btn("Stop", () => { stopped = true; });
  const lastBtn = btn("Last online", () => void loadLast());
  lastBtn.title = "Reads when the members shown were last online (one request per 100 members, up to 200)";
  const csvBtn = btn("Download CSV", () => download(`roxtra-members-${c.gid}-${day(Date.now())}.csv`, membersCsv(visible(), last)));
  const visible = () => filterMembers(all, { q: search.value, roleId });

  // bulk (default off twice: the option, then this tick)
  const bulkOn = c.s["groups.configBulk"] === true && !!c.me && (c.me.changeRank || c.me.remove);
  const tick = h("input", { type: "checkbox", class: "rx-gc-tick" });
  const target = h("select", { "aria-label": "New role", disabled: true });
  const changeBtn = btn("Change role…", () => void bulk("role"));
  const exileBtn = btn("Exile…", () => void bulk("exile"), "rx-gc-danger");
  const pickShown = btn("Select shown", () => { for (const m of visible().slice(0, DRAW_MAX)) picked.add(m.userId); draw(); });
  const clearBtn = btn("Clear", () => { picked.clear(); draw(); });
  const pickedTxt = h("span", { class: "rx-gc-sub" });
  const prog = h("div", { class: "rx-gc-prog", hidden: true });
  tick.addEventListener("change", () => draw());
  const bulkBar = bulkOn ? h("div", { class: "rx-gc-bulk" },
    h("label", null, tick, "Enable bulk actions"), pickShown, clearBtn, pickedTxt, h("span", { class: "rx-gc-sp" }),
    c.me!.changeRank ? target : "", c.me!.changeRank ? changeBtn : "", c.me!.remove ? exileBtn : "", prog) : "";

  function syncBulk() {
    if (!bulkOn) return;
    const on = tick.checked && !busy;
    for (const b of [pickShown, clearBtn, changeBtn, exileBtn]) b.disabled = !on;
    target.disabled = !on;
    if (!picked.size) { changeBtn.disabled = true; exileBtn.disabled = true; }
    pickedTxt.textContent = `${full(picked.size)} selected`;
  }

  function draw() {
    const v = visible();
    const can = bulkOn && tick.checked && !busy;
    tbody.replaceChildren(...(v.length ? v.slice(0, DRAW_MAX).map((m) => {
      const box = h("input", { type: "checkbox", "aria-label": `Select ${m.username}`, checked: picked.has(m.userId), disabled: !can || m.userId === c.uid || (c.me != null && m.rank >= c.me.rank) });
      box.addEventListener("change", () => { box.checked ? picked.add(m.userId) : picked.delete(m.userId); syncBulk(); });
      const img = heads.get(m.userId);
      return h("tr", { "data-uid": String(m.userId) },
        bulkOn ? h("td", null, box) : "",
        h("td", null, h("div", { class: "rx-gc-user" }, img ? h("img", { src: img, alt: "", loading: "lazy" }) : h("span", { class: "rx-gc-ph" }),
          h("div", null, h("a", { href: `/users/${m.userId}/profile`, target: "_blank", rel: "noopener" }, m.displayName), h("div", { class: "rx-gc-sub" }, `@${m.username}`)))),
        h("td", null, m.role), h("td", { class: "rx-n" }, String(m.rank)),
        h("td", { class: "rx-gc-sub" }, last.has(m.userId) ? when(Date.parse(last.get(m.userId)!)) : ""),
        h("td", { class: "rx-n rx-gc-sub" }, String(m.userId)));
    }) : [h("tr", null, h("td", { colspan: 6, class: "rx-gc-msg" }, busy ? "Loading…" : "No members match."))]));
    info.textContent = `${full(v.length)} shown of ${full(all.length)} loaded${roleId ? "" : " (newest first)"}` + (v.length > DRAW_MAX ? `. The table shows the first ${DRAW_MAX}; the CSV has all ${full(v.length)}.` : ".") +
      (cursor ? "" : " That is every member in this view.") + " Roblox does not tell when someone joined.";
    more.disabled = busy || !cursor; loadAll.disabled = busy || !cursor; stopBtn.hidden = !busy; csvBtn.disabled = !v.length; lastBtn.disabled = busy || !v.length;
    syncBulk();
    void loadHeads(v.slice(0, DRAW_MAX).map((m) => m.userId));
  }
  async function loadHeads(ids: number[]) {
    const need = ids.filter((id) => !heads.has(id));
    for (let i = 0; i < need.length; i += 100) {
      const part = need.slice(i, i + 100);
      const r = await rbx<{ data?: { targetId: number; state: string; imageUrl: string | null }[] }>(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${part.join(",")}&size=48x48&format=Webp`, { ttl: 300_000 }).catch(() => ({ data: [] }));
      let got = false;
      for (const t of r.data ?? []) if (t.state === "Completed" && t.imageUrl && /^https:\/\/[a-z0-9.-]*rbxcdn\.com\//i.test(t.imageUrl)) { heads.set(t.targetId, t.imageUrl); got = true; }
      for (const id of part) if (!heads.has(id)) heads.set(id, "");
      if (got) for (const tr of tbody.querySelectorAll<HTMLElement>("tr[data-uid]")) {
        const id = Number(tr.dataset.uid), src = heads.get(id), ph = tr.querySelector(".rx-gc-ph");
        if (src && ph) ph.replaceWith(h("img", { src, alt: "", loading: "lazy" }));
      }
    }
  }
  async function loadLast() {
    const ids = visible().slice(0, DRAW_MAX).map((m) => m.userId).filter((id) => !last.has(id));
    lastBtn.disabled = true;
    try {
      for (let i = 0; i < ids.length; i += 100) {
        // presence is a POST that only reads (no account change); the shared client adds the CSRF token
        const r = await rbx<unknown>("https://presence.roblox.com/v1/presence/users", { method: "POST", body: { userIds: ids.slice(i, i + 100) }, ttl: 120_000, retry429: false });
        for (const [k, v] of parseLastOnline(r)) last.set(k, v);
      }
      if (!last.size) info.textContent += " Roblox did not share last-online times.";
    } catch (e) { info.textContent = errText(e); }
    draw();
  }

  async function load(pagesWanted: number, reset = false) {
    if (busy && !reset) return;
    const my = reset ? ++gen : gen;
    if (reset) { all = []; cursor = ""; picked.clear(); }
    busy = true; stopped = false; draw();
    try {
      for (let p = 0; p < pagesWanted && cursor !== null && !stopped; p++) {
        const role = roles.find((r) => r.id === roleId);
        const url = roleId ? `${G}/${c.gid}/roles/${roleId}/users?limit=100&sortOrder=Desc${cur(cursor)}` : `${G}/${c.gid}/users?limit=100&sortOrder=Desc${cur(cursor)}`;
        const r = await rbx<{ data?: unknown[]; nextPageCursor?: string | null }>(url, { private: true, ttl: 60_000, retry429: false });
        if (my !== gen) return;
        all = mergeMembers(all, parseMembers(r, role));
        const next = r.nextPageCursor || null;
        cursor = next && next !== cursor ? next : null;
        if (pagesWanted > 1) { info.textContent = `Loading… ${full(all.length)} members`; if (p % 5 === 4) draw(); }
        if (pagesWanted > 1) await new Promise((res) => setTimeout(res, 250));   // polite pace for big communities
      }
    } catch (e) { if (my === gen) { busy = false; draw(); info.textContent = errText(e); return; } }
    if (my === gen) { busy = false; draw(); }
  }

  async function bulk(kind: "role" | "exile") {
    if (!bulkOn || !tick.checked || busy || !c.me) return;
    const role = roles.find((r) => r.id === Number(target.value));
    if (kind === "role" && !role) return;
    const action: BulkAction = kind === "role" ? { kind: "role", role: role! } : { kind: "exile" };
    const chosen = all.filter((m) => picked.has(m.userId));
    const plan = planBulk(chosen, c.me, action);
    if (plan.error) { info.textContent = plan.error; return; }
    if (!plan.ok.length) { info.textContent = "Nobody in the selection can be changed (see the skipped reasons)."; return; }
    if (plan.ok.length > BULK_MAX) { info.textContent = `Select at most ${BULK_MAX} members per run.`; return; }
    const n = plan.ok.length;
    const names = plan.ok.slice(0, 15).map((m) => h("li", null, `${m.displayName} (@${m.username}) · ${m.role}`));
    const ok = await confirmDialog({
      title: kind === "role" ? `Change the role of ${plural(n, "member")}?` : `Exile ${plural(n, "member")}?`,
      body: [kind === "role" ? `They will get the role "${role!.name}" (rank ${role!.rank}).` : "They are removed from the community. They can ask to join again unless banned.",
        h("ul", null, ...names, n > 15 ? h("li", null, `and ${full(n - 15)} more`) : ""),
        plan.skipped.length ? h("p", null, `Skipped ${plural(plan.skipped.length, "member")}: ${[...new Set(plan.skipped.map((x) => x.why))].join(", ")}.`) : "",
        h("p", null, `One at a time, about ${Math.round(BULK_DELAY_MS / 100) / 10} s apart (${Math.ceil((n * BULK_DELAY_MS) / 60000)} min). You can stop at any time.`)],
      confirm: kind === "role" ? `Change ${plural(n, "role")}` : `Exile ${plural(n, "member")}`, danger: kind === "exile",
    });
    if (!ok || busy) return;
    busy = true; stopped = false; draw();
    const stop = btn("Stop", () => { stopped = true; stop.disabled = true; });
    const text = h("span", null, `0 of ${full(n)}…`);
    prog.replaceChildren(text, stop); prog.hidden = false;
    const ids = plan.ok.map((m) => m.userId);
    const res = await runSequential(ids, async (id) => {
      if (await freshViewerId() !== c.uid) throw new ApiError(401, "Account changed");
      if (kind === "role") return rbx(`${G}/${c.gid}/users/${id}`, { method: "PATCH", body: { roleId: role!.id }, expectedViewer: c.uid, ttl: 0, retry429: false });
      return rbx(`${G}/${c.gid}/users/${id}`, { method: "DELETE", expectedViewer: c.uid, ttl: 0, retry429: false });
    }, { delayMs: BULK_DELAY_MS, maxRetries: 3, stopped: () => stopped || !root.isConnected, onProgress: (d, t) => { text.textContent = `${full(d)} of ${full(t)}…`; } });
    const done = new Set(res.done);
    all = kind === "exile" ? all.filter((m) => !done.has(m.userId)) : all.map((m) => (done.has(m.userId) ? { ...m, roleId: role!.id, role: role!.name, rank: role!.rank } : m));
    for (const id of done) picked.delete(id);
    busy = false;
    prog.replaceChildren(h("span", null, `${kind === "role" ? "Changed" : "Exiled"} ${full(res.done.length)} of ${full(n)}.` +
      (res.failed.length ? ` ${full(res.failed.length)} failed (${[...new Set(res.failed.map((f) => f.status || "network"))].join(", ")}).` : "") +
      (res.skipped.length ? ` ${full(res.skipped.length)} not done (stopped).` : "")));
    draw();
  }

  void (async () => {
    root.append(msg("Loading roles…"));
    try { roles = await c.roles(); } catch { roles = []; }
    for (const r of assignableRoles(roles, c.me?.rank ?? 0)) target.append(h("option", { value: String(r.id) }, `${r.name} (rank ${r.rank})`));
    roleBox.replaceChildren(sel("Role", [["0", "All roles (newest first)"], ...roles.filter((r) => r.rank > 0).map((r) => [String(r.id), `${r.name} · ${full(r.members)}`] as [string, string])], "0",
      (v) => { roleId = Number(v); void load(1, true); }));
    root.replaceChildren(
      h("div", { class: "rx-gc-bar" }, roleBox, search, h("span", { class: "rx-gc-sp" }), more, loadAll, stopBtn, lastBtn, csvBtn),
      bulkBar, info,
      h("div", { class: "rx-gc-scroll" }, h("table", null, h("thead", null, h("tr", null, bulkOn ? h("th", null, "") : "", h("th", null, "Member"), h("th", null, "Role"), h("th", { class: "rx-n" }, "Rank"), h("th", null, "Last online"), h("th", { class: "rx-n" }, "User ID"))), tbody)));
    void load(1, true);
  })();
  return root;
}

// ── Roles ───────────────────────────────────────────────────────────────────
function rolesTab(c: Ctx): HTMLElement {
  const root = h("div", null, msg("Loading roles…"));
  void (async () => {
    let roles: Role[];
    try { roles = await c.roles(); } catch (e) { root.replaceChildren(msg(errText(e))); return; }
    const perms = new Map<number, Record<string, boolean> | null>();
    let a = "all", b = "", onlyDiff = false;
    const table = h("div");
    const matrixBox = h("div");
    const permBtn = btn(`Load permissions (${Math.min(roles.filter((r) => r.rank > 0).length, PERM_ROLES)} roles)`, () => void loadPerms());
    permBtn.title = "One request per role. Roblox only answers for roles your own role may see.";
    const copy = (id: number) => {
      const done = (t: string) => { const b2 = root.querySelector<HTMLElement>(`[data-copy="${id}"]`); if (b2) { b2.textContent = t; setTimeout(() => { b2.textContent = "Copy"; }, 1200); } };
      void navigator.clipboard?.writeText(String(id)).then(() => done("Copied"), () => done("Failed"));
    };
    const drawRoles = () => table.replaceChildren(h("div", { class: "rx-gc-scroll", style: { maxHeight: "none" } }, h("table", null,
      h("thead", null, h("tr", null, h("th", { class: "rx-n" }, "Rank"), h("th", null, "Role"), h("th", { class: "rx-n" }, "Members"), h("th", { class: "rx-n" }, "Permissions on"), h("th", null, "Role ID"))),
      h("tbody", null, ...roles.map((r) => h("tr", null, h("td", { class: "rx-n" }, String(r.rank)), h("td", null, r.name), h("td", { class: "rx-n" }, full(r.members)),
        h("td", { class: "rx-n" }, perms.has(r.id) ? (perms.get(r.id) ? String(permCount(perms.get(r.id)!)) : "hidden") : "-"),
        h("td", null, h("span", { class: "rx-gc-sub" }, String(r.id)), h("button", { type: "button", class: "rx-gc-copy", "data-copy": String(r.id), onclick: () => copy(r.id) }, "Copy"))))),
      h("tfoot", null, h("tr", null, h("td", null, ""), h("td", { class: "rx-gc-sub" }, "Total"), h("td", { class: "rx-n" }, full(roles.reduce((n, r) => n + r.members, 0))), h("td", null, ""), h("td", null, ""))))));
    const shown = () => {
      const withPerms = roles.filter((r) => perms.has(r.id));
      if (a === "all") return withPerms;
      return comparePair(roles, a, b) ?? withPerms.filter((r) => String(r.id) === a); // Compare then With, whatever their ranks
    };
    function drawMatrix() {
      const cols = shown();
      if (!cols.length) { matrixBox.replaceChildren(); return; }
      const m = permMatrix(cols.map((r) => perms.get(r.id) ?? null), onlyDiff);
      const opts: [string, string][] = roles.filter((r) => perms.has(r.id)).map((r) => [String(r.id), `${r.name} (${r.rank})`]);
      // With is always an explicit pick: changing Compare clears it, and A is not offered as its own partner.
      const selA = sel("Compare", [["all", "All roles"], ...opts], a, (v) => { a = v; b = ""; drawMatrix(); });
      const selB = sel("With", [["", "Choose a role"], ...opts.filter(([k]) => k !== a)], b, (v) => { b = v; drawMatrix(); });
      const diff = h("input", { type: "checkbox", checked: onlyDiff, onchange: () => { onlyDiff = !onlyDiff; drawMatrix(); } });
      // Agent JSON: only for an explicit A -> B pick, only on a real click, only while the same account is signed in; contents stated before the click.
      const pair = comparePair(roles, a, b);
      let agent: HTMLElement | "" = "";
      if (pair) {
        const [ra, rb] = pair;
        const agentBtn = btn("Agent JSON", async (e) => {
          if (!e.isTrusted) return;
          const json = JSON.stringify(roleSnapshot(c.gid, c.uid, ra, rb, perms), null, 2) + "\n"; // fixed at click time
          agentBtn.disabled = true;
          if (!await sameViewer()) { agentBtn.parentElement?.replaceChildren(STALE); return; }
          agentBtn.disabled = false;
          if (a !== String(ra.id) || b !== String(rb.id)) return; // picks changed while checking: save nothing
          download(`roxtra-role-compare-${c.gid}-${ra.id}-${rb.id}-${day(Date.now())}.json`, json, "application/json");
        });
        // Share with MCP (Chromium only): the same snapshot, same checks, handed to the worker's one fixed share route. Never sent without this click.
        const said = h("span", { role: "status" });
        const shareBtn = btn("Share with MCP", async (e) => {
          if (!e.isTrusted) return;
          const snapshot = roleSnapshot(c.gid, c.uid, ra, rb, perms); // fixed at click time
          shareBtn.disabled = true; said.textContent = " Sharing\u2026";
          if (!await sameViewer()) { shareBtn.parentElement?.replaceChildren(STALE); return; }
          if (a !== String(ra.id) || b !== String(rb.id)) { shareBtn.disabled = false; said.textContent = ""; return; } // picks changed: share nothing
          const r = await (chrome.runtime.sendMessage({ type: MCP_SHARE, snapshot }) as Promise<McpStatus | undefined>).catch(() => undefined);
          shareBtn.disabled = false;
          said.textContent = " " + (r?.ok ? `Shared ${ra.name} \u2192 ${rb.name} with MCP.` : r?.error ?? "Could not reach ROXTRA. Reload the page.");
        });
        const mcp = mcpSupported();
        agent = h("p", { class: "rx-gc-note" }, agentBtn, ...(mcp ? [" ", shareBtn] : []),
          ` Saves your user ID, community ID and both roles (${ra.name} \u2192 ${rb.name}) with all visible permissions. Missing permissions stay unknown.`,
          ...(mcp ? [" Sharing replaces the last report. Any chat with ROXTRA enabled can read it.", said] : []));
      }
      matrixBox.replaceChildren(
        h("div", { class: "rx-gc-bar", style: { marginTop: "16px" } }, h("b", null, "Permissions"), selA, a !== "all" ? h("span", null, "with ", selB) : "",
          h("label", { class: "rx-gc-sub" }, diff, " Only differences"), h("span", { class: "rx-gc-sp" }),
          btn("Download CSV", () => download(`roxtra-role-permissions-${c.gid}-${day(Date.now())}.csv`, permsCsv(cols, m)))), agent,
        m.length ? h("div", { class: "rx-gc-scroll" }, h("table", null,
          h("thead", null, h("tr", null, h("th", null, "Area"), h("th", null, "Permission"), ...cols.map((r) => h("th", { class: "rx-n", title: `Rank ${r.rank}` }, r.name)))),
          h("tbody", null, ...m.map((row) => h("tr", { class: new Set(row.values.filter((v) => v !== null)).size > 1 && cols.length === 2 ? "rx-gc-diff" : null },
            h("td", { class: "rx-gc-sub" }, row.group), h("td", null, row.label),
            ...row.values.map((v) => h("td", { class: `rx-n ${v ? "rx-gc-yes" : "rx-gc-no"}` }, v === null ? "?" : v ? "Yes" : "No"))))))) : msg(!onlyDiff ? "No permissions to show." : a !== "all" && !pair ? "Choose a second role." : "No confirmed differences."));
    }
    // The tab's viewer id is read once at mount: before trusting loaded permissions or saving them, Roblox must still report that account on this community's page.
    const STALE = "The signed-in account or page changed. Reload the page, then try again.";
    const sameViewer = async () => configureId(location.search) === c.gid && await freshViewerId() === c.uid;
    async function loadPerms() {
      permBtn.disabled = true; permBtn.textContent = "Loading…";
      if (!await sameViewer()) { permBtn.textContent = "Reload the page"; matrixBox.replaceChildren(msg(STALE)); return; }
      const list = roles.filter((r) => r.rank > 0).slice(0, PERM_ROLES);
      // An empty permission set means nothing was readable: shown as hidden / null, never "0 on".
      await Promise.all(list.map((r) => orHidden(rbx<unknown>(`${G}/${c.gid}/roles/${r.id}/permissions`, { private: true, ttl: 300_000, retry429: false }))
        .then((p) => { const f = p == null ? null : flattenPerms(p); perms.set(r.id, f && Object.keys(f).length ? f : null); }).catch(() => { perms.set(r.id, null); })));
      if (!await sameViewer()) { perms.clear(); permBtn.textContent = "Reload the page"; drawRoles(); matrixBox.replaceChildren(msg(STALE)); return; }
      permBtn.textContent = "Permissions loaded";
      drawRoles(); drawMatrix();
    }
    drawRoles();
    root.replaceChildren(h("div", { class: "rx-gc-bar" }, h("span", { class: "rx-gc-sub" }, `${roles.length} roles. Member counts come from Roblox.`), h("span", { class: "rx-gc-sp" }), permBtn,
      btn("Roles CSV", () => download(`roxtra-roles-${c.gid}-${day(Date.now())}.csv`, [["Rank", "Role", "Members", "Role ID"], ...roles.map((r) => [r.rank, r.name, r.members, r.id])].map((x) => x.map(csvCell).join(",")).join("\r\n") + "\r\n"))),
      table, matrixBox);
  })();
  return root;
}

// ── Audit log ───────────────────────────────────────────────────────────────
function auditTab(c: Ctx): HTMLElement {
  let rows: AuditRow[] = [], cursor: string | null = "", type = "", busy = false, stopped = false, gen = 0;
  const search = h("input", { type: "search", placeholder: "Search loaded entries (who, what, details)", "aria-label": "Search the audit log" });
  const from = h("input", { type: "date", "aria-label": "From" }), to = h("input", { type: "date", "aria-label": "To" });
  for (const el of [search, from, to]) el.addEventListener("input", () => draw());
  const typeSel = sel("Action", [["", "All actions"], ...AUDIT_TYPES.map((t) => [t, auditLabel(t)] as [string, string])], "", (v) => { type = v; void load(1, true); });
  const more = btn("Load more", () => void load(1));
  const many = btn(`Load ${full(AUDIT_PAGES * 100)}`, () => void load(AUDIT_PAGES));
  const stopBtn = btn("Stop", () => { stopped = true; });
  const visible = () => filterAudit(rows, { q: search.value, from: from.value, to: to.value });
  const csvBtn = btn("Download CSV", () => download(`roxtra-audit-log-${c.gid}-${day(Date.now())}.csv`, auditCsv(visible())));
  const chips = h("div", { class: "rx-gc-chips" });
  const info = h("p", { class: "rx-gc-note" });
  const tbody = h("tbody");
  function draw() {
    const v = visible();
    chips.replaceChildren(...auditCounts(v).slice(0, 8).map((x) => h("button", { type: "button", class: "rx-chip", title: "Show only this action (asks Roblox)", onclick: () => { typeSel.value = x.type; type = x.type; void load(1, true); } }, `${auditLabel(x.type)} · ${full(x.count)}`)));
    tbody.replaceChildren(...(v.length ? v.slice(0, 500).map((r) => h("tr", null, h("td", { class: "rx-gc-sub", style: { whiteSpace: "nowrap" } }, when(r.at)),
      h("td", null, r.actorId ? h("a", { href: `/users/${r.actorId}/profile`, target: "_blank", rel: "noopener" }, r.actor || String(r.actorId)) : r.actor, h("div", { class: "rx-gc-sub" }, r.actorRole)),
      h("td", null, auditLabel(r.type)), h("td", { class: "rx-gc-details" }, r.text))) : [h("tr", null, h("td", { colspan: 4, class: "rx-gc-msg" }, busy ? "Loading…" : "No entries match."))]));
    info.textContent = `${full(v.length)} shown of ${full(rows.length)} loaded` + (rows.length ? `, back to ${day(rows[rows.length - 1].at)}` : "") + (v.length > 500 ? ". The table shows 500; the CSV has all." : ".") + (cursor ? "" : " That is the whole log for this filter.");
    more.disabled = busy || !cursor; many.disabled = busy || !cursor; stopBtn.hidden = !busy; csvBtn.disabled = !v.length;
  }
  async function load(pagesWanted: number, reset = false) {
    if (busy && !reset) return;
    const my = reset ? ++gen : gen;
    if (reset) { rows = []; cursor = ""; }
    busy = true; stopped = false; draw();
    try {
      for (let p = 0; p < pagesWanted && cursor !== null && !stopped; p++) {
        const r = await rbx<{ data?: unknown[]; nextPageCursor?: string | null }>(`${G}/${c.gid}/audit-log?limit=100&sortOrder=Desc${type ? `&actionType=${encodeURIComponent(type)}` : ""}${cur(cursor)}`, { private: true, ttl: 60_000, retry429: false });
        if (my !== gen) return;
        rows = rows.concat(parseAudit(r));
        const next = r.nextPageCursor || null;
        cursor = next && next !== cursor ? next : null;
        if (pagesWanted > 1) { draw(); await new Promise((res) => setTimeout(res, 300)); }
      }
    } catch (e) { if (my === gen) { busy = false; draw(); info.textContent = errText(e); return; } }
    if (my === gen) { busy = false; draw(); }
  }
  void load(1, true);
  return h("div", null,
    h("div", { class: "rx-gc-bar" }, typeSel, search, from, to, h("span", { class: "rx-gc-sp" }), more, many, stopBtn, csvBtn),
    chips, info, h("div", { class: "rx-gc-scroll" }, h("table", null, h("thead", null, h("tr", null, h("th", null, "When"), h("th", null, "Who"), h("th", null, "Action"), h("th", null, "Details"))), tbody)));
}

// ── Revenue ─────────────────────────────────────────────────────────────────
const GROUP_TYPES: [string, string][] = [["Sale", "Sales"], ["EngagementPayout", "Engagement payouts"], ["AdsRevsharePayout", "Immersive ads"],
  ["SubscriptionsRevsharePayout", "Subscriptions"], ["PublishingAdvanceRebates", "Publishing advance rebates"], ["AffiliateSale", "Affiliate sales"]];
function revenueTab(c: Ctx): HTMLElement {
  const code = typeof c.s["money.currency"] === "string" ? (c.s["money.currency"] as string) : "USD";
  return revenueView({
    label: `community-${c.gid}`, types: GROUP_TYPES, money: { code }, availableLabel: "Funds available", availableShort: "Funds", flip: ["GroupPayout"],
    page: (type, cursor) => orHidden(rbx<Page>(`https://apis.roblox.com/transaction-records/v1/groups/${c.gid}/transactions?transactionType=${encodeURIComponent(type)}&limit=100&sortOrder=Desc${cur(cursor)}`,
      { private: true, ttl: 60_000, retry429: false })),
    summary: async (p) => { const r = await groupRevenue(c.gid, p); if (r == null) return null; const x = parseRevenue(r); return { lines: x.lines, pending: x.pending }; },
    available: () => groupFunds(c.gid),
  });
}

// ── Mount ───────────────────────────────────────────────────────────────────
type TabKey = "members" | "roles" | "audit" | "revenue";
let mounted = false;
export async function mountConfig(s: Settings): Promise<void> {
  const gid = configureId(location.search);
  if (!gid || mounted) return;
  const uid = await viewerId();
  if (!uid) return;
  mounted = true;
  injectStyle("roxtra-groupconfig", CSS);
  const me = parseMe(await orHidden(rbx<unknown>(`${G}/${gid}/membership`, { private: true, ttl: 60_000 })).catch(() => null), uid);
  let rolesP: Promise<Role[]> | null = null;
  const ctx: Ctx = { gid, uid, me, s, roles: () => (rolesP ??= rbx<unknown>(`${G}/${gid}/roles`, { ttl: 300_000 }).then(parseRoles).catch((e) => { rolesP = null; throw e; })) };

  const tabs: [TabKey, string, boolean, (c: Ctx) => HTMLElement][] = [
    ["members", "Members", true, membersTab],
    ["roles", "Roles", true, rolesTab],
    ["audit", "Audit log", !!me?.viewAudit, auditTab],
    ["revenue", "Revenue analytics", !!(me?.spend || me?.payouts), revenueTab],
  ];
  const avail = tabs.filter((t) => t[2]);
  const panes = new Map<TabKey, HTMLElement>();
  const body = h("div", { class: "rx-gc-body", hidden: true });
  const bar = h("div", { class: "rx-gc-tabs", role: "tablist", "aria-label": "Community tools" });
  const card = h("div", { class: "rx-gc-card rx-gc-shut" }, bar, body);
  let open = (await readMine(K_OPEN).catch(() => false)) === true;
  let current: TabKey = "members";
  const toggle = h("button", { type: "button", class: "rx-gc-btn", "aria-expanded": "false", onclick: () => { open = !open; void writeMine(K_OPEN, open); show(current); } }, "Open");
  const sec = h("section", { id: "rx-gc", "aria-label": "ROXTRA community tools" },
    sectionHead("Community tools", "Configure page tools", [toggle]), card);

  function show(key: TabKey) {
    current = key;
    for (const b of bar.querySelectorAll<HTMLElement>("[role=tab]")) b.setAttribute("aria-selected", String(open && b.dataset.key === key));
    body.hidden = !open;
    card.classList.toggle("rx-gc-shut", !open);
    toggle.textContent = open ? "Close" : "Open";
    toggle.setAttribute("aria-expanded", String(open));
    if (!open) return;
    for (const [k, p] of panes) p.hidden = k !== key;
    if (!panes.has(key)) { const t = avail.find((x) => x[0] === key)!; const p = h("div", { role: "tabpanel" }, t[3](ctx)); panes.set(key, p); body.append(p); }
  }
  for (const [key, label] of avail) bar.append(h("button", { type: "button", role: "tab", class: "rx-gc-tab", "data-key": key, "aria-selected": "false",
    onclick: () => { open = true; void writeMine(K_OPEN, true); show(key); } }, label));

  const follow = () => {
    const sec2 = configSection(location.hash);
    const key = (sec2 === "audit" ? "audit" : sec2) as TabKey;
    if (avail.some((t) => t[0] === key)) show(key); else show(current);
  };
  // Placement: BELOW Roblox's Configure content (end of the content column), so Roblox's header ("Configure <name>", "By <owner> /
  // Community Funds") and its left menu + section stay where Roblox draws them. A small "Community tools" button goes after Roblox's
  // "Back to Community" link (when found) and opens + scrolls to the section. Roblox's Configure page swaps its section on hash
  // changes; the section is put back (the same element, state kept) when that dropped it.
  const jump = h("button", { type: "button", class: "rx-gc-jump", "aria-controls": "rx-gc", title: "ROXTRA community tools (below the page)",
    onclick: () => { if (!open) { open = true; void writeMine(K_OPEN, true); show(current); } sec.scrollIntoView({ behavior: "smooth", block: "start" }); } }, "Community tools");
  const place = () => {
    const content = document.getElementById("content");
    if (!sec.isConnected) content?.append(sec);
    if (!jump.isConnected && content) {
      const back = [...content.querySelectorAll<HTMLAnchorElement>(`a[href*="/communities/${gid}"]`)].find((a) => /back/i.test(a.textContent ?? ""));
      back?.insertAdjacentElement("afterend", jump);
    }
  };
  await waitFor("#content h1, #content", 8000);
  place();
  follow();
  addEventListener("hashchange", () => { follow(); setTimeout(place, 300); });
  for (const ms of [2500, 6000]) setTimeout(place, ms);
}
