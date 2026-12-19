// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-269.js:880-1400 (Configure Private Server page: status pill, renewal line, members list with remove, friends switch, active switch, subscription toggle, copy link)
// Private server overview on roblox.com/private-server/configure (servers.privatePage; loaded by pages/misc.ts as content/privateserver-ui.js).
// A summary card at the top of Roblox's #content, in the page flow; Roblox's own configure form stays below and keeps working.
// Read-only by default: one GET games/v1/vip-servers/{id}. With servers.privateManage (default OFF): rename, turn on/off, friends may join,
// remove an allowed player, stop/restart renewal: one PATCH each, only after a confirm that states the change and the request.
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx, thumb, getAuthedUserId } from "../shared/api";
import { confirmDialog } from "../shared/confirm";
import * as P from "../shared/privateServer";

const CSS = `
#rx-ps{margin:0 0 16px;padding:16px;border:1px solid var(--rx-line);border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);font:14px/1.4 var(--rx-font)}
#rx-ps *{box-sizing:border-box}
#rx-ps .rx-ph{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
#rx-ps .rx-ph img{width:64px;height:64px;border-radius:var(--rx-r2);background:var(--rx-surface-3);object-fit:cover}
#rx-ps h2{margin:0;font-size:20px;font-weight:700;color:var(--rx-text-strong);overflow-wrap:anywhere}
#rx-ps .rx-sub{color:var(--rx-text-muted);font-size:13px}
#rx-ps .rx-sub a{color:var(--rx-text-strong);font-weight:600}
#rx-ps .rx-st{display:inline-flex;align-items:center;height:22px;padding:0 10px;border-radius:var(--rx-pill);font-size:12px;font-weight:700;border:1px solid var(--rx-line-strong)}
#rx-ps .rx-st[data-tone=pos]{color:var(--rx-pos);background:var(--rx-pos-soft)}
#rx-ps .rx-st[data-tone=neg]{color:var(--rx-neg);background:var(--rx-neg-soft)}
#rx-ps .rx-st[data-tone=muted]{color:var(--rx-text-muted)}
#rx-ps dl{display:grid;grid-template-columns:max-content minmax(0,1fr) auto;gap:8px 16px;align-items:center;margin:16px 0 0}
#rx-ps dt{color:var(--rx-text-muted)}
#rx-ps dd{margin:0;color:var(--rx-text-strong);overflow-wrap:anywhere}
#rx-ps button{min-height:30px;padding:0 12px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-pill);background:none;color:var(--rx-text-strong);font:600 13px/1 var(--rx-font);cursor:pointer;white-space:nowrap}
#rx-ps button:hover:not(:disabled){background:var(--rx-hover)}
#rx-ps button:disabled{opacity:.5;cursor:default}
#rx-ps input[type=text]{height:30px;padding:0 8px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r1);background:var(--rx-surface-0);color:var(--rx-text-strong);font:inherit;width:min(260px,100%)}
#rx-ps h3{margin:16px 0 8px;font-size:15px;color:var(--rx-text-strong)}
#rx-ps ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
#rx-ps li{display:flex;align-items:center;gap:8px;padding:6px 8px;border:1px solid var(--rx-line);border-radius:var(--rx-r2);min-width:0}
#rx-ps li img{width:32px;height:32px;border-radius:50%;background:var(--rx-surface-3)}
#rx-ps li a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--rx-text-strong)}
#rx-ps .rx-note{margin:12px 0 0;color:var(--rx-text-muted);font-size:12px}
#rx-ps .rx-err{color:var(--rx-neg)}
`;

let s: Settings = {};
let root: HTMLElement | null = null;
let ps: P.Ps | null = null;
let state: "loading" | "ok" | "error" = "loading";
let errText = "";
let busy = false;
let note = "";
const manage = () => s["servers.privateManage"] === true;
const fmt = () => s["ui.dateFormat"];
const off = () => s["servers.privatePage"] === false;

function render(): void {
  if (!root) return;
  if (state !== "ok" || !ps) {
    root.replaceChildren(h("div", { class: state === "error" ? "rx-sub rx-err" : "rx-sub" }, state === "loading" ? "Loading private server…" : errText));
    return;
  }
  const p = ps, st = P.psStatus(p), m = manage();
  const icon = h("img", { alt: "" });
  if (p.game.id) void thumb("games/icons", p.game.id).then((u) => { if (u) icon.src = u; });
  const btn = (label: string, c: P.Change, attr: string) => h("button", { type: "button", "data-do": attr, disabled: busy, onclick: (e: Event) => { if (e.isTrusted) void change(c); } }, label);
  const nameRow: (Node | null)[] = [h("dt", null, "Name"), h("dd", null, p.name || "(no name)")];
  if (m) {
    const box = h("input", { type: "text", maxlength: String(P.NAME_MAX), value: p.name, "aria-label": "New name" }) as HTMLInputElement;
    nameRow[1] = h("dd", null, box);
    nameRow.push(h("button", { type: "button", "data-do": "rename", disabled: busy, onclick: (e: Event) => { if (e.isTrusted) void change({ kind: "name", name: box.value }); } }, "Rename"));
  } else nameRow.push(h("span"));
  const rows: (Node | null)[] = [
    ...nameRow,
    h("dt", null, "Status"), h("dd", null, h("span", { class: "rx-st", "data-tone": st.tone }, st.label)),
    m && !p.sub.expired ? btn(p.active ? "Turn off" : "Turn on", { kind: "active", on: !p.active }, "active") : h("span"),
    h("dt", null, "Renewal"), h("dd", null, P.renewalLine(p, fmt())),
    m && P.costsRobux(p) && !p.sub.priceChanged ? btn(p.sub.active ? "Stop renewal" : "Renew", { kind: "renew", on: !p.sub.active }, "renew") : h("span"),
    h("dt", null, "Price"), h("dd", null, p.sub.price > 0 ? `R$ ${p.sub.price.toLocaleString("en-US")} a month` : "Free"), h("span"),
    h("dt", null, "Friends"), h("dd", null, p.friendsAllowed ? "Your friends can join" : "Only the players below"),
    m && !p.sub.expired ? btn(p.friendsAllowed ? "Stop friends" : "Allow friends", { kind: "friends", on: !p.friendsAllowed }, "friends") : h("span"),
    h("dt", null, "Invite link"), h("dd", null, p.link ? "On: anyone with the link can join" : "No link"),
    p.link ? h("button", { type: "button", "data-do": "copy", onclick: () => void navigator.clipboard.writeText(p.link).then(() => { note = "Link copied."; render(); }, () => { note = "Could not copy the link."; render(); }) }, "Copy link") : h("span"),
  ];
  const people = h("ul", null, p.users.map((u) => {
    const img = h("img", { alt: "", loading: "lazy" });
    void thumb("users/avatar-headshot", u.id, "48x48").then((x) => { if (x) img.src = x; });
    return h("li", { "data-uid": u.id }, img, h("a", { href: `/users/${u.id}/profile`, title: "@" + u.name }, u.display || u.name),
      m && !p.sub.expired ? h("button", { type: "button", "data-do": "remove", disabled: busy, onclick: (e: Event) => { if (e.isTrusted) void change({ kind: "remove", user: u }); } }, "Remove") : null);
  }));
  root.replaceChildren(
    h("div", { class: "rx-ph" }, icon, h("div", null, h("h2", null, p.name || "Private server"),
      h("div", { class: "rx-sub" }, h("a", { href: `/games/${p.game.rootPlaceId}` }, p.game.name || "Experience"), " · ", h("a", { href: `/games/${p.game.rootPlaceId}#!/game-instances` }, "Servers")))),
    h("dl", null, rows),
    h("h3", null, `Allowed players (${p.users.length})`),
    p.users.length ? people : h("div", { class: "rx-sub" }, "Nobody is on the list. Add people with Roblox's form below."),
    h("p", { class: "rx-note", "aria-live": "polite" }, note || (m ? "Every change asks you to confirm first." : "Read-only overview. Roblox's own settings are below; turn on \"Change private server settings from the overview\" in Roxtra for buttons here.")));
}

async function change(c: P.Change): Promise<void> {
  if (!ps || busy || !manage()) return;
  const why = P.blocked(ps, c);
  if (why) { note = why; render(); return; }
  const d = P.describe(ps, c, fmt());
  if (!(await confirmDialog({ title: d.title, body: [h("ul", null, d.lines.map((l) => h("li", null, l)))], confirm: d.confirm, danger: d.danger })) || !manage() || !ps) return;
  const req = P.requestFor(ps, c);
  busy = true; note = ""; render();
  try {
    const res = await rbx<unknown>(req.url, { method: req.method, body: req.body, fresh: true, retry429: false });
    ps = P.normalizePs(res) ?? P.applyChange(ps, c); // vip-servers/{id} answers with the whole server; permissions/subscription with a part
    note = "Saved.";
  } catch (e) {
    const status = (e as { status?: number }).status;
    note = status === 429 ? "Roblox asks you to wait a few minutes before changing this server again." : "Roblox did not accept the change. Nothing else was sent.";
  }
  busy = false;
  render();
}

async function mount(): Promise<void> {
  if (root) return;
  const id = P.psIdFromUrl(location.pathname, location.search);
  if (!id || off()) return;
  const me = await getAuthedUserId().catch(() => 0);
  if (!me) return;
  const content = await waitFor<HTMLElement>("#content", 10000);
  if (!content || root || off()) return;
  injectStyle("rx-ps-style", CSS);
  root = h("section", { id: "rx-ps", "aria-label": "Private server (Roxtra overview)" });
  content.prepend(root);
  render();
  try {
    const got = P.normalizePs(await rbx<unknown>(P.psUrl(id), { fresh: true, retry429: false }));
    if (got) { ps = got; state = "ok"; } else { state = "error"; errText = "Roblox's answer for this private server could not be read."; }
  } catch (e) {
    const status = (e as { status?: number }).status;
    state = "error";
    errText = status === 403 ? "You are not the owner of this private server." : status === 404 || status === 400 ? "This private server does not exist or has private servers turned off." : "The private server could not be loaded.";
  }
  render();
}

function apply(next: Settings): void {
  const was = manage();
  s = next;
  if (s["servers.privatePage"] === false) { root?.remove(); root = null; return; }
  if (!root) void mount();
  else if (was !== manage()) render();
}
export const ready = loadSettings().then((v) => { apply(v); watchSettings(apply); });
