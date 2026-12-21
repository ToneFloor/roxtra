// Status bubbles (lazy content/status-ui.js; imported by pages/profile.ts and pages/home.ts). RoValra keeps statuses on its own
// servers, which ROXTRA never calls; this uses the "s:<text>" line in a player's Roblox About text instead (the format RoValra
// used before), so reading is one users.roblox.com GET and nothing leaves Roblox. No pictures (RoValra-server only).
//   profile.status      - the bubble under the profile header
//   profile.statusHome  - hover a friend on Home to see theirs
//   profile.statusEdit  - (default OFF) click your own bubble to edit that line of your About text; asks before saving
// Adapted from RoValra (GPL-3.0) src/content/features/profile/header/status.js@4c2206d. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList } from "../shared/dom";
import { rbx } from "../shared/api";
import { freshViewerId, viewerId } from "../shared/session";
import { confirmDialog } from "../shared/confirm";
import { openDialog } from "../shared/rvDialog";
import { STATUS_MAX, statusFrom, withStatus } from "../shared/rvProfile";

const CSS = `
.rx-status{position:relative;display:inline-block;max-width:420px;margin:12px 0 2px;padding:8px 14px;border:1px solid var(--rx-line);border-radius:16px;background:var(--rx-surface-2);color:var(--rx-text-strong);font:500 13px/1.4 var(--rx-font);overflow-wrap:anywhere;text-align:left}
.rx-status::before{content:"";position:absolute;top:-6px;left:22px;width:10px;height:10px;background:var(--rx-surface-2);border:solid var(--rx-line);border-width:1px 0 0 1px;transform:rotate(45deg)}
button.rx-status{cursor:pointer}
.rx-status-pop{position:fixed;z-index:1000;max-width:240px;margin:0;pointer-events:none;box-shadow:var(--rx-shadow-2)}
.rx-status-pop::before{display:none}
`;

const userUrl = (id: number) => `https://users.roblox.com/v1/users/${id}`;
const about = async (id: number, fresh = false) =>
  (await rbx<{ description?: unknown }>(userUrl(id), { ttl: 600_000, fresh, retry429: false })).description;

async function profile(uid: number, canEdit: boolean) {
  const me = await viewerId();
  const own = me === uid;
  let status = statusFrom(await about(uid).catch(() => ""));
  const edit = own && canEdit;
  if (!status && !edit) return;
  const more = await waitFor(".profile-platform-container .more-btn", 10_000);
  const root = more?.closest(".profile-platform-container");
  if (!root) return;
  const text = () => status || "Add a status…";
  const bubble = edit
    ? h("button", { type: "button", class: "rx-status", "data-rx": "status", title: "Click to edit your status", onclick: (e: Event) => { if (e.isTrusted) void editor(); } }, text())
    : h("div", { class: "rx-status", "data-rx": "status", title: "Status from their About text" }, text());
  const wrap = h("div", { "data-rx": "status-wrap" }, bubble);
  const place = () => {
    const btn = root.querySelector(".more-btn");
    if (btn && !wrap.isConnected) btn.after(wrap);
  };
  place();
  const mo = watchList(root, place, 50);
  setTimeout(() => mo.disconnect(), 20_000);

  async function editor() {
    const d = openDialog("Edit status");
    const input = h("input", { type: "text", maxlength: String(STATUS_MAX), value: status.replace(/\.\.\.$/, ""), "aria-label": "Status", style: { width: "100%" } });
    const msg = h("div", { class: "rx-msg", "aria-live": "polite" }, "Saved as an \"s:\" line in your Roblox About text, so anyone can read it there. Leave empty to remove it.");
    const save = h("button", { type: "button", onclick: async (e: Event) => {
      if (!e.isTrusted) return;
      const value = input.value.trim();
      if (!(await confirmDialog({ title: value ? "Change your About text?" : "Remove your status?", body: value ? `Your About text gets this line: s:${value}` : "The \"s:\" line is removed from your About text.", confirm: "Save" }))) return;
      save.disabled = true;
      try {
        if (await freshViewerId() !== uid) throw new Error("account");
        const old = await about(uid, true);
        if (typeof old !== "string") throw new Error("read");
        const next = withStatus(old, value);
        if (next === null) { msg.textContent = "Your About text is too long to add this (Roblox allows 1000 characters)."; save.disabled = false; return; }
        const f = await rbx<{ isFiltered?: boolean }>("https://apis.roblox.com/game-update-notifications/v1/filter", { method: "POST", body: next, ttl: 0, retry429: false });
        if (f?.isFiltered !== false) { msg.textContent = "Roblox's text filter would tag this. Nothing was changed."; save.disabled = false; return; }
        await rbx("https://users.roblox.com/v1/description", { method: "POST", body: { description: next }, expectedViewer: uid, ttl: 0, retry429: false });
        status = statusFrom(next);
        bubble.textContent = text();
        d.close();
      } catch { msg.textContent = "Roblox did not accept the change."; save.disabled = false; }
    } }, "Save");
    d.body.append(input, msg, save);
  }
}

function home() {
  const TILE = ".friends-carousel-tile";
  let pop: HTMLElement | null = null, over: Element | null = null, timer = 0;
  const hide = () => { clearTimeout(timer); pop?.remove(); pop = null; over = null; };
  document.addEventListener("mouseover", (e) => {
    const tile = (e.target as Element | null)?.closest?.(TILE) ?? null;
    if (tile === over) return;
    hide();
    if (!tile) return;
    over = tile;
    const id = Number(/\/users\/(\d+)\//.exec(tile.querySelector('a[href*="/users/"]')?.getAttribute("href") ?? "")?.[1] ?? 0);
    if (!id) return;
    timer = window.setTimeout(async () => {
      const status = statusFrom(await about(id).catch(() => ""));
      if (!status || over !== tile || !tile.isConnected) return;
      const r = tile.getBoundingClientRect();
      pop = h("div", { class: "rx-status rx-status-pop", "data-rx": "status-pop" }, status);
      document.body.append(pop);
      pop.style.left = `${Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8))}px`;
      pop.style.top = `${Math.max(8, r.top - pop.offsetHeight - 6)}px`;
    }, 350); // a passing mouse costs no request
  });
  document.addEventListener("scroll", hide, true);
}

async function main() {
  const s = await loadSettings();
  if (!s["profile.status"]) return;
  injectStyle("rx-status-style", CSS);
  const uid = Number(/\/users\/(\d+)\/profile/.exec(location.pathname)?.[1] ?? 0);
  if (uid) await profile(uid, !!s["profile.statusEdit"]);
  else if (/\/home\/?$/.test(location.pathname) && s["profile.statusHome"]) home();
}
void main();
