// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-257.js:258-347,505-528 (select, confirm, run, live status flow)
// Bulk unblock on Roblox settings > Privacy. Default OFF (account.bulkUnblock). Self-contained panel at the top of the
// Privacy tab: it does not depend on Roblox's own blocked-users markup. Nothing is requested until the user opens the panel; the only state-changing
// call (unblock-user) happens after an explicit confirm that lists exactly who, one person at a time with a pause and 429 backoff.
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { inPage, release } from "../shared/inpage";
import { icon } from "../shared/icons";
import { getBlockedUsersPage, getUsersByIds, unblockUser } from "../shared/api";
import { freshViewerId, metaViewerId } from "../shared/session";
import { diffAfter, readBlockedList, resolveSelection, runBulkUnblock, type ItemStatus } from "../shared/unblock";

const CSS = `
#rx-unblock{font:13px var(--rx-font);color:var(--rx-text)}
#rx-unblock[hidden]{display:none}
#rx-unblock *{box-sizing:border-box}
#rx-unblock .rx-pill{cursor:pointer;font-weight:700;padding:9px 16px;border-radius:99px;border:0;background:var(--rx-primary);color:var(--rx-on-primary);box-shadow:var(--rx-shadow-2)}
#rx-unblock .rx-panel{width:min(440px,calc(100vw - 32px));max-height:75vh;overflow:auto;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:var(--rx-shadow-2);padding:12px;border:1px solid var(--rx-line);transform-origin:100% 100%;animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-unblock h3{margin:0 0 8px;font-size:16px;display:flex;align-items:center;gap:8px;color:var(--rx-text-strong)}
#rx-unblock .rx-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:18px}
#rx-unblock .rx-btn{cursor:pointer;border:1px solid var(--rx-line);background:var(--rx-surface-2);color:inherit;border-radius:var(--rx-r2);padding:5px 10px;font:inherit}
#rx-unblock .rx-btn.rx-danger{background:var(--rx-neg);border-color:transparent;color:var(--rx-on-neg);font-weight:700}
#rx-unblock .rx-btn[disabled]{opacity:.45;cursor:default}
#rx-unblock .rx-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:6px}
#rx-unblock input[type=text]{font:inherit;padding:4px 8px;border-radius:var(--rx-r2);border:1px solid var(--rx-line);background:var(--rx-surface-0);color:inherit;flex:1;min-width:120px}
#rx-unblock .rx-r{display:flex;align-items:center;gap:8px;border-top:1px solid var(--rx-line);padding:6px 0}
#rx-unblock .rx-r a{color:var(--rx-link);font-weight:700;text-decoration:none}
#rx-unblock .rx-who{min-width:0;flex:1}
#rx-unblock .rx-st{margin-left:auto;font-size:12px;white-space:nowrap;opacity:.8}
#rx-unblock .rx-st.rx-done{color:var(--rx-pos);opacity:1}
#rx-unblock .rx-st.rx-failed{color:var(--rx-neg);opacity:1}
#rx-unblock .rx-msg{padding:8px 0}
#rx-unblock .rx-note{font-size:12px;color:var(--rx-text-muted);margin:2px 0 6px}
#rx-unblock .rx-confirm{border:2px solid var(--rx-neg);border-radius:var(--rx-r2);padding:10px;margin:6px 0}
#rx-unblock .rx-confirm ul{margin:6px 0;padding-left:18px;max-height:30vh;overflow:auto}
`;

type Person = { id: number; name: string; displayName: string };
const label = (p: Person) => (p.name ? (p.displayName && p.displayName !== p.name ? `${p.displayName} (@${p.name})` : `@${p.name}`) : `User ${p.id}`);
const STATUS_TEXT = { waiting: "Waiting", working: "Unblocking…", sent: "Sent", done: "Unblocked", failed: "Failed", skipped: "Skipped" };

let root: HTMLElement | null = null, enabled = false;

function mount() {
  injectStyle("roxtra-unblock", CSS);
  root = h("div", { id: "rx-unblock", hidden: !onPrivacyTab() });
  const pill: HTMLButtonElement = h("button", { class: "rx-pill", onclick: () => { pill.remove(); open(root!, pill); } }, "Blocked users");
  root.append(pill);
  // top of Roblox's own Privacy tab content (live-selectors.md "/my/account"); floats clear of the chat only when that is not found
  void inPage(root, { at: "#settings-container .tab-content", where: "afterbegin", side: "right" });
}

function unmount() { release(root); root?.remove(); root = null; }

/** The Privacy tab is the hash route `#!/privacy` (see docs/port/specs/live-selectors.md, /my/account). */
const onPrivacyTab = () => /^#!\/privacy(\/|$|\?)/.test(location.hash);

function open(host: HTMLElement, pill: HTMLElement) {
  let list: Person[] = [], loadedAll = true, closed = false;
  let viewer: number;
  const selected = new Set<number>();
  let query = "";
  const body = h("div");
  const panel = h("div", { class: "rx-panel" },
    h("h3", null, "Blocked users", h("button", { class: "rx-x", title: "Close", "aria-label": "Close and stop remaining requests", onclick: () => {
      closed = true;
      closeAnimated(panel, { remove: true, done: () => { host.append(pill); pill.focus(); } });
    } }, icon("close", 18))), body);
  host.append(panel);
  const active = () => !closed && panel.isConnected && onPrivacyTab();
  const sameViewer = async () => active() && await freshViewerId() === viewer && active();
  const readList = () => readBlockedList(async cursor => active() ? getBlockedUsersPage(50, cursor) : null);
  function stopped() {
    body.replaceChildren(h("div", { class: "rx-msg rx-result", role: "alert" },
      "Could not verify the same account. Stopped remaining requests. Reload to check your blocked list."));
  }

  async function names(ids: number[]): Promise<Map<number, Person>> {
    const m = new Map<number, Person>();
    for (let i = 0; i < ids.length && active(); i += 200) {
      try {
        const r = await getUsersByIds(ids.slice(i, i + 200));
        for (const u of r.data ?? []) m.set(u.id, { id: u.id, name: u.name, displayName: u.displayName ?? u.name });
      } catch { /* names are cosmetic: ids still work */ }
    }
    return m;
  }

  async function load() {
    body.replaceChildren(h("div", { class: "rx-msg" }, "Loading your blocked list…"));
    const id = await freshViewerId();
    const pageViewer = metaViewerId();
    if (!id || (pageViewer && id !== pageViewer)) return stopped();
    viewer = id;
    const res = await readList();
    if (!res) { body.replaceChildren(h("div", { class: "rx-msg rx-err" }, "Could not read your blocked list from Roblox. "), h("button", { class: "rx-btn rx-retry", onclick: () => void load() }, "Try again")); return; }
    const nm = await names(res.ids);
    if (!await sameViewer()) return stopped();
    list = res.ids.map((id) => nm.get(id) ?? { id, name: "", displayName: "" });
    loadedAll = res.complete;
    for (const id of [...selected]) if (!res.ids.includes(id)) selected.delete(id);
    renderList();
  }

  function renderList() {
    if (!list.length) { body.replaceChildren(h("div", { class: "rx-msg rx-empty" }, loadedAll ? "You have not blocked anyone." : "Could not load the full list. Try again.")); return; }
    let shown: Person[] = [];
    const go = h("button", { class: "rx-btn rx-danger rx-bulk", disabled: true, onclick: () => confirmView() }, "Unblock selected");
    const upd = () => { go.disabled = selected.size === 0; go.textContent = `Unblock selected (${selected.size})`; };
    const all = h("input", { type: "checkbox", class: "rx-all", "aria-label": "Select all shown" }) as HTMLInputElement;
    const area = h("div"); // typing in the search box replaces only this: the search input itself stays (and keeps focus)
    const fill = () => {
      const q = query.trim().toLowerCase();
      shown = q ? list.filter((p) => label(p).toLowerCase().includes(q) || String(p.id) === q) : list;
      const rows = h("div", { class: "rx-list" }, ...shown.map((p) => {
        const cb = h("input", { type: "checkbox", class: "rx-sel", "aria-label": `Select ${label(p)}` }) as HTMLInputElement;
        cb.checked = selected.has(p.id);
        cb.addEventListener("change", () => { cb.checked ? selected.add(p.id) : selected.delete(p.id); all.checked = shown.every((x) => selected.has(x.id)); upd(); });
        return h("div", { class: "rx-r", "data-id": p.id }, cb, h("div", { class: "rx-who" }, h("a", { href: `/users/${p.id}/profile`, target: "_blank" }, label(p))));
      }));
      all.checked = shown.length > 0 && shown.every((p) => selected.has(p.id));
      area.replaceChildren(shown.length ? rows : h("div", { class: "rx-msg" }, "No matches."));
    };
    all.addEventListener("change", () => { for (const p of shown) all.checked ? selected.add(p.id) : selected.delete(p.id); fill(); upd(); });
    const search = h("input", { type: "text", placeholder: `Search ${list.length} blocked`, value: query, "aria-label": "Search blocked users",
      oninput: () => { query = search.value; fill(); } }) as HTMLInputElement;
    fill();
    body.replaceChildren(
      h("div", { class: "rx-bar" }, search, go),
      h("div", { class: "rx-bar" }, h("label", null, all, " Select all shown"), h("span", { class: "rx-note rx-count" }, `${list.length} blocked${loadedAll ? "" : " (list may be incomplete)"}`)),
      h("div", { class: "rx-note" }, "Only people you pick are unblocked, and only after you confirm."),
      area);
    upd();
  }

  // ── Confirm exactly who, then one at a time with live status ──
  function confirmView() {
    const who = resolveSelection(list, selected);
    if (!who.length) return;
    const cancel = h("button", { class: "rx-btn rx-confirm-no", onclick: () => { renderList(); body.querySelector<HTMLElement>(".rx-bulk")?.focus(); } }, "Cancel");
    body.replaceChildren(h("div", { class: "rx-confirm", role: "group", "aria-label": "Confirm unblock" },
      h("strong", null, `Unblock ${who.length} ${who.length === 1 ? "person" : "people"}? They will be able to find and contact you again. You can block anyone again from their profile.`),
      h("ul", null, ...who.map((p) => h("li", null, label(p)))),
      h("div", { class: "rx-bar" },
        h("button", { class: "rx-btn rx-danger rx-confirm-yes", onclick: (e: Event) => { if (e.isTrusted) void run(who); } }, `Yes, unblock ${who.length}`),
        cancel)));
    cancel.focus();
  }

  async function run(who: Person[]) {
    const cells = new Map<number, HTMLElement>();
    const setSt = (id: number, s: ItemStatus | "sent", info?: string) => {
      const c = cells.get(id); if (!c) return;
      c.className = `rx-st${s === "done" ? " rx-done" : s === "failed" || s === "skipped" ? " rx-failed" : ""}`; c.dataset.status = s;
      c.textContent = info && s !== "done" ? `${STATUS_TEXT[s]} (${info})` : STATUS_TEXT[s];
    };
    const prog = h("div", { class: "rx-msg rx-progress" }, `Unblocking 0/${who.length}…`);
    body.replaceChildren(prog, h("div", { class: "rx-list" }, ...who.map((p) => {
      const c = h("span", { class: "rx-st" }); cells.set(p.id, c);
      return h("div", { class: "rx-r", "data-id": p.id }, h("div", { class: "rx-who" }, label(p)), c);
    })));
    let finished = 0;
    const ids = who.map((p) => p.id);
    const res = await runBulkUnblock(ids, (id) => unblockUser(id, viewer), {
      canContinue: sameViewer,
      onStatus: (id, s, info) => {
        setSt(id, s === "done" ? "sent" : s, info);
        if (s === "done" || s === "failed" || s === "skipped") prog.textContent = `Unblocking ${++finished}/${who.length}…`;
      },
    });
    // RoGold re-reads the list afterwards and reports only what really is gone.
    if (!active()) return;
    if (res.skipped.length) return stopped();
    prog.textContent = "Checking your blocked list…";
    const after = await readList();
    if (!await sameViewer()) return stopped();
    const diff = diffAfter(ids, after);
    let summary: string;
    if (!diff) summary = `Could not confirm the result with Roblox (${res.done.length} requests went through, ${res.failed.length} failed). Reload the page to see your list.`;
    else {
      for (const id of diff.unblocked) { setSt(id, "done"); selected.delete(id); }
      for (const id of diff.stillBlocked) setSt(id, "failed", "still blocked");
      const gone = new Set(diff.unblocked);
      list = list.filter((p) => !gone.has(p.id));
      summary = `Unblocked ${diff.unblocked.length}.` + (diff.stillBlocked.length ? ` ${diff.stillBlocked.length} could not be unblocked and are still selected.` : "");
    }
    prog.className = "rx-msg rx-result"; prog.setAttribute("role", "status"); prog.textContent = summary;
    body.append(h("div", { class: "rx-bar", style: { marginTop: "8px" } }, h("button", { class: "rx-btn rx-back", onclick: () => renderList() }, "Back to the list")));
  }

  void load();
}

function syncVisibility() {
  if (!enabled) return;
  if (!onPrivacyTab()) unmount();
  else if (!root) mount();
  else root.hidden = false;
}

void loadSettings().then(async (s) => {
  enabled = s["account.bulkUnblock"] === true;
  if (enabled) mount();
  window.addEventListener("hashchange", syncVisibility);
  watchSettings((n) => {
    const v = n["account.bulkUnblock"] === true;
    if (v === enabled) return;
    enabled = v;
    if (!v) unmount(); else if (!root) mount();
  });
});
