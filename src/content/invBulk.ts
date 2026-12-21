// Bulk actions on your OWN inventory page (lazy content/invbulk-ui.js, imported by inventory.ts while one is on). Both default OFF;
// every run needs a confirm click, goes one request at a time, can be stopped, and stops on Roblox's rate limit.
//   inventory.bulkBadges - #!/badges: remove several badges from your inventory (permanent)
//   servers.privateBulk  - #!/private-servers: turn several of your private servers on or off
// Adapted from RoValra (GPL-3.0) src/content/features/profile/badges/bulkRemover.js@4c2206d
// Adapted from RoValra (GPL-3.0) src/content/features/profile/privateserver.js@4c2206d
import { loadSettings, type Settings } from "../shared/settingsCore";
import { h, waitFor } from "../shared/dom";
import { getMyPrivateServers, rbx, thumb, ApiError, type PrivateServerSub } from "../shared/api";
import { freshViewerId, viewerId } from "../shared/session";
import { confirmDialog } from "../shared/confirm";
import { openDialog, type Dialog } from "../shared/rvDialog";

const DELAY_MS = 600;
type Row = { id: number; name: string; note: string; img: (el: HTMLImageElement) => void };
type Action = { label: string; danger?: boolean; confirm(n: number): { title: string; body: string }; run(id: number, me: number): Promise<unknown>; done?: string };
type Page = { rows: Row[]; next: string };

function panel(title: string, intro: string, me: number, load: (cursor: string) => Promise<Page>, actions: Action[]) {
  let stop = false, running = false;
  const d: Dialog = openDialog(title, () => { stop = true; });
  const picked = new Set<number>();
  const list = h("div", { class: "rx-list" });
  const msg = h("div", { class: "rx-msg", "aria-live": "polite" }, "Loading…");
  let cursor = "";
  const more = h("button", { type: "button", hidden: true, onclick: () => void next() }, "Load more");
  const all = h("button", { type: "button", "data-do": "all", onclick: () => {
    const boxes = [...list.querySelectorAll<HTMLInputElement>("input")];
    const on = boxes.some((b) => !b.checked);
    for (const b of boxes) { b.checked = on; b.dispatchEvent(new Event("change")); }
  } }, "Select all");
  const halt = h("button", { type: "button", hidden: true, onclick: () => { stop = true; } }, "Stop");
  const buttons = actions.map((a) => h("button", { type: "button", class: a.danger ? "rx-danger" : "", disabled: true, onclick: (e: Event) => { if (e.isTrusted) void run(a); } }, a.label));
  const paint = () => {
    for (const [i, b] of buttons.entries()) { b.disabled = running || !picked.size; b.textContent = picked.size ? `${actions[i].label} (${picked.size})` : actions[i].label; }
    all.disabled = running; more.disabled = running;
  };
  const add = (r: Row) => {
    const box = h("input", { type: "checkbox", "data-id": r.id });
    const img = h("img", { alt: "" });
    r.img(img);
    box.addEventListener("change", () => { if (box.checked) picked.add(r.id); else picked.delete(r.id); paint(); });
    list.append(h("label", { class: "rx-row" }, box, img, h("span", { title: r.name }, r.name), h("small", null, r.note)));
  };
  async function next() {
    more.disabled = true;
    try {
      const page = await load(cursor);
      page.rows.forEach(add);
      cursor = page.next;
      more.hidden = !cursor;
      msg.textContent = list.children.length ? intro : "Nothing to show here.";
    } catch { msg.textContent = "Couldn't load the list. Try again in a minute."; }
    paint();
  }
  async function run(a: Action) {
    const ids = [...picked];
    if (!ids.length || running) return;
    if (!(await confirmDialog({ ...a.confirm(ids.length), confirm: a.label, danger: a.danger }))) return;
    if (await freshViewerId() !== me) { msg.textContent = "The signed-in account changed. Reload the page."; return; }
    running = true; stop = false; halt.hidden = false; paint();
    let ok = 0, bad = 0, limited = false;
    for (const [i, id] of ids.entries()) {
      if (stop) break;
      msg.textContent = `${i + 1} of ${ids.length}…`;
      try {
        await a.run(id, me);
        ok++;
        picked.delete(id);
        list.querySelector(`input[data-id="${id}"]`)?.closest("label")?.remove();
      } catch (e) {
        bad++;
        if (e instanceof ApiError && (e.status === 429 || e.status === 401)) { limited = true; break; }
      }
      if (i < ids.length - 1 && !stop) await new Promise((r) => setTimeout(r, DELAY_MS));
    }
    running = false; halt.hidden = true;
    msg.textContent = `${ok} ${a.done ?? "done"}${bad ? `, ${bad} failed` : ""}${limited ? ". Roblox stopped it (rate limit or signed out)" : stop ? ". Stopped" : ""}.`;
    paint();
  }
  d.body.append(h("div", { class: "rx-bar" }, all, ...buttons, halt), msg, list, more);
  void next();
}

function badges(me: number) {
  panel("Remove badges", "Removing a badge from your inventory can't be undone (you would have to earn it again).", me, async (cursor) => {
    const r = await rbx<{ data?: { id: number; name: string; awardingUniverse?: { name?: string } }[]; nextPageCursor?: string | null }>(
      `https://badges.roblox.com/v1/users/${me}/badges?limit=100&sortOrder=Desc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { private: true, ttl: 0 });
    return {
      next: r.nextPageCursor ?? "",
      rows: (r.data ?? []).map((b) => ({ id: b.id, name: b.name, note: b.awardingUniverse?.name ?? "", img: (el) => void thumb("badges/icons", b.id).then((u) => { if (u) el.src = u; }) })),
    };
  }, [{
    label: "Remove", danger: true, done: "removed",
    confirm: (n) => ({ title: `Remove ${n} badge${n === 1 ? "" : "s"}?`, body: `${n === 1 ? "This badge leaves" : "These badges leave"} your inventory for good. Roblox cannot give ${n === 1 ? "it" : "them"} back.` }),
    run: (id, uid) => rbx(`https://badges.roblox.com/v1/user/badges/${id}`, { method: "DELETE", expectedViewer: uid, ttl: 0, retry429: false }),
  }]);
}

function servers(me: number) {
  const set = (on: boolean): Action => ({
    label: on ? "Turn on" : "Turn off", done: on ? "turned on" : "turned off",
    confirm: (n) => ({ title: `Turn ${n} private server${n === 1 ? "" : "s"} ${on ? "on" : "off"}?`, body: on ? "Each one can be joined again." : "Nobody can join them while they are off. Renewal and price are not changed." }),
    run: (id, uid) => rbx(`https://games.roblox.com/v1/vip-servers/${id}`, { method: "PATCH", body: { active: on }, expectedViewer: uid, ttl: 0, retry429: false }),
  });
  panel("Private servers", "Turning a server on or off changes nothing about its renewal.", me, async (cursor) => {
    const r = await getMyPrivateServers(0, cursor);
    const mine = (r.data ?? []).filter((s: PrivateServerSub) => s.ownerId === undefined || s.ownerId === me);
    return {
      next: r.nextPageCursor ?? "",
      rows: mine.map((s) => ({ id: s.privateServerId, name: s.name || "(no name)", note: `${s.universeName ?? ""}${s.active === false ? " · off" : s.active ? " · on" : ""}`, img: (el) => { el.hidden = true; } })),
    };
  }, [set(false), set(true)]);
}

async function main() {
  const where = /\/users\/(?:(\d+)\/)?inventory/.exec(location.pathname);
  if (!where) return;
  const s: Settings = await loadSettings();
  const me = await viewerId();
  if (!me || (where[1] && Number(where[1]) !== me)) return;
  const h1 = await waitFor<HTMLElement>("#content h1", 8000);
  if (!h1) return;
  let button: HTMLElement | null = null;
  const sync = () => {
    const badge = /badges/i.test(location.hash) && s["inventory.bulkBadges"], ps = /private-?servers/i.test(location.hash) && !/other/i.test(location.hash) && s["servers.privateBulk"];
    button?.remove();
    button = null;
    if (!badge && !ps) return;
    button = h("button", { type: "button", class: "btn-control-md", "data-rx": badge ? "bulk-badges" : "bulk-ps", style: { margin: "0 8px 10px 0" }, onclick: () => (badge ? badges(me) : servers(me)) },
      badge ? "Bulk remove badges" : "Bulk private servers");
    h1.after(button);
  };
  sync();
  addEventListener("hashchange", sync);
}
void main();
