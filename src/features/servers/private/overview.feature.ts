// A clear summary on top of Roblox's Configure Private Server page. Only a read, until "Change private server settings" is on: then each change
// asks first. Roblox's own form stays below.
// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-269.js:880-1400 (what the page shows).
import { h, type Feature, type Start } from "../../../core";
import { ApiError, read, viewer } from "../../../core/net";
import { thumb } from "../../../core/lookups";
import { button, mask, mount, tip } from "../../../ui";
import { avatar, badge, emptyState, failed, reorder, skeleton, swap } from "../../../ui/flow.shared";
import { textField } from "../../../ui/forms.shared";
import { iServer } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { change } from "./io";
import { safeInviteLink } from "./details";
import { costsRobux, NAME_MAX, normalizePs, psIdFromUrl, psStatus, psUrl, renewalLine, type Change, type Ps } from "./model";

export const feature: Feature = { on: "servers.privatePage", pages: ["privateServer"], when: { near: "#content" } };
const CSS = `
.ps{display:grid;gap:24px;margin:0 0 24px;padding:24px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}
.top{display:flex;align-items:center;gap:16px}.top>div{min-width:0;flex:1}.top h2{overflow-wrap:anywhere}.pic{flex:none;width:64px;height:64px;border-radius:var(--rx-rp);background:var(--rx-surface-3);object-fit:cover}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px 24px}.facts b{display:block;margin-top:2px;overflow-wrap:anywhere}
.part{display:grid;gap:12px}.row{display:flex;flex-wrap:wrap;align-items:end;gap:8px}
.men{position:relative;display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:8px}.men>li{display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 8px 8px 12px;border-radius:var(--rx-r2);box-shadow:inset 0 0 0 1px var(--rx-line)}
.men a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-decoration:none;font-weight:600}`;

export const start: Start = async (ctx) => {
  const id = psIdFromUrl(location.pathname, location.search), me = viewer();
  if (!id || !me) return;
  const host = h("div", { id: "rx-ps" }), ui = mount(host, { signal: ctx.signal, css: CSS });
  const box = h("section", { class: "ps", "aria-label": "Private server (ROXTRA overview)" }, skeleton("text", { count: 4 }));
  ui.box.append(box);
  ctx.place(host, { at: "#content", where: "first" });
  let p: Ps;
  for (;;) try { const got = await read(ctx, psUrl(id), { parse: normalizePs, fresh: true, private: true, retry: false }); if (!got) throw new Error("part missing"); p = got; break; }
  catch (e) {
    if (ctx.signal.aborted) return;
    const s = e instanceof ApiError ? e.status : -1;
    if (![-1, 400, 403, 404].includes(s)) { await new Promise<void>((again) => { void swap(box, failed("Couldn't load the private server. Roblox's own page below still works.", e, again)); }); if (ctx.signal.aborted) return; continue; }
    void swap(box, emptyState({ icon: iServer, title: s === 403 ? "You are not the owner of this private server." : s === 404 || s === 400 ? "This private server does not exist or has private servers turned off."
      : "Roblox's answer for this private server couldn't be read.", text: "Roblox's own page below still works." }));
    return;
  }

  // ── what never changes its place ──
  const name = mask(h("h2"), "servers"), status = h("span"), pic = h("img", { class: "pic", alt: "" }), game = h("a", { href: `/games/${p.game.rootPlaceId}` }, p.game.name || "Game");
  if (p.game.id) void thumb(ctx, "games/icons", p.game.id).then((src) => { if (src) pic.src = src; }, () => {});
  const fact = (label: string, hidden?: "servers" | "robux" | "friends") => { const v = h("b"); return { el: h("div", null, h("span", { class: "muted small" }, label), hidden ? mask(v, hidden) : v), v }; };
  const renewal = fact("Renewal"), price = fact("Price", "robux"), friends = fact("Friends"), link = fact("Invite link");
  const copy = button({ label: "Copy link", kind: "primary", onPress() {
    const url = safeInviteLink(p.link);
    if (!url) { toast({ text: "Roblox gave no usable invite link.", kind: "bad" }); return; }
    navigator.clipboard.writeText(url).then(() => toast({ text: "Invite link copied", kind: "good" }), () => toast({ text: "Your browser refused to copy it.", kind: "bad" }));
  } });
  copy.el.dataset["do"] = "copy";
  const people = h("ul", { class: "men" }), peopleTitle = h("h3"), nobody = h("p", { class: "muted" }, "Nobody is on the list. Add people with Roblox's form below.");
  const note = h("p", { class: "muted small rx-note", role: "status" });
  let buttons: HTMLElement[] = [];
  const act = (label: string, what: string, c: () => Change, kind: "normal" | "danger" = "normal") => {
    const b = button({ label, kind, onPress() { b.set({ busy: true }); void run(c()).finally(() => b.set({ busy: false })); } });
    b.el.dataset["do"] = what;
    return b.el;
  };
  const field = textField({ label: "Name", maxLength: NAME_MAX, value: p.name, onInput: () => field.set({ error: null }), onSubmit: () => void run({ kind: "name", name: field.input.value }) });
  mask(field.input, "servers");
  const rename = h("div", { class: "row" }, h("div", { style: { flex: "1", maxWidth: "320px" } }, field.el), act("Rename", "rename", () => ({ kind: "name", name: field.input.value })));
  const more = h("div", { class: "row" }), group = h("div", { class: "part", hidden: true }, h("h3", null, "Change this server"), rename, more);

  const put = (el: HTMLElement, text: string) => { if (el.textContent === text) return; if (el.isConnected && el.textContent) void swap(el, text, { from: "up" }); else el.textContent = text; };
  const cards = new Map<number, { el: HTMLElement; end: HTMLElement }>();
  const manage = () => ctx.get("servers.privateManage") === true;
  function draw(): void {
    const s = psStatus(p), open = manage() && !p.sub.expired;
    put(name, p.name || "Private server"); if (status.textContent !== s.label) status.replaceChildren(badge(s.label, { tone: s.tone === "pos" ? "good" : s.tone === "neg" ? "bad" : "neutral", dot: true }));
    put(renewal.v, renewalLine(p)); put(price.v, p.sub.price > 0 ? `R$ ${p.sub.price.toLocaleString("en-US")} a month` : p.sub.price === 0 ? "Free" : "Unknown");
    put(friends.v, p.friendsAllowed ? "Your friends can join" : "Only the players below"); put(link.v, p.link ? "On: anyone with the link can join" : "No link");
    copy.set({ disabled: !p.link });
    peopleTitle.textContent = `Allowed players (${p.users.length})`; nobody.hidden = p.users.length > 0;
    void reorder(people, () => {
      const keep = new Set(p.users.map((u) => u.id));
      for (const [uid, c] of cards) if (!keep.has(uid)) { cards.delete(uid); c.el.remove(); }
      for (const u of p.users) {
        let c = cards.get(u.id);
        if (!c) {
          const face = h("span"), end = h("span"), el = h("li", { "data-uid": u.id }, face, tip(h("a", { href: `/users/${u.id}/profile` }, u.display || u.name), "friends", `@${u.name}`), end);
          mask(el, "friends"); face.append(avatar({ name: u.display || u.name, size: 32 }));
          void thumb(ctx, "users/avatar-headshot", u.id, "48x48").then((src) => { if (src) face.replaceChildren(avatar({ name: u.display || u.name, src, size: 32 })); }, () => {});
          cards.set(u.id, c = { el, end }); people.append(el);
        }
        if (open !== !!c.end.firstChild) c.end.replaceChildren(...(open ? [act("Remove", "remove", () => ({ kind: "remove", user: u }))] : []));
      }
    });
    group.hidden = !manage();
    if (manage()) {
      buttons = [...(open ? [act(p.active ? "Turn off" : "Turn on", "active", () => ({ kind: "active", on: !p.active }), p.active ? "danger" : "normal"), act(p.friendsAllowed ? "Stop friends" : "Allow friends", "friends", () => ({ kind: "friends", on: !p.friendsAllowed }))] : []),
        ...(costsRobux(p) && !p.sub.priceChanged ? [act(p.sub.active && !p.sub.expired ? "Stop renewal" : "Renew", "renew", () => ({ kind: "renew", on: !p.sub.active || p.sub.expired }), p.sub.active && !p.sub.expired ? "danger" : "normal")] : [])];
      more.replaceChildren(...buttons);
    }
  }
  const say = (text: string) => put(note, text || (manage() ? "Every change asks you to confirm first." : "Read-only overview. Roblox's own settings are below. Turn on \"Edit from the server summary\" in ROXTRA for buttons here."));
  let busy = false;
  async function run(c: Change): Promise<void> {
    if (busy || !manage()) return;
    busy = true;
    try {
      const r = await change(ctx, "servers.privateManage", p, c, me!);
      if (ctx.signal.aborted) return;
      if (r.server) p = r.server;
      if (c.kind === "name" && r.state === "refused") field.set({ error: r.text }); else if (c.kind === "name" && r.state === "done") field.set({ value: p.name, error: null });
      say(r.text); draw();
    } finally { busy = false; }
  }
  draw(); say("");
  void swap(box, [h("div", { class: "top" }, pic, h("div", null, name, h("div", { class: "muted" }, game, " · ", h("a", { href: `/games/${p.game.rootPlaceId}#!/game-instances` }, "Servers"))), status, copy.el),
    h("div", { class: "facts", style: { marginTop: "24px" } }, renewal.el, price.el, friends.el, link.el), h("div", { style: { marginTop: "24px" } }, group), h("div", { class: "part", style: { marginTop: "24px" } }, peopleTitle, people, nobody), h("div", { style: { marginTop: "16px" } }, note)]);
  ctx.watch(["servers.privateManage", "ui.dateFormat"], () => { draw(); say(""); });
};
