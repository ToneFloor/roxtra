// On top of Roblox's "Configure Private Server" page: what this server is, costs and allows. With a second setting on, the same box changes it.
import { h, type Ctx, type Feature, type Start } from "../../../core";
import { robux } from "../../../core/format";
import { thumb } from "../../../core/lookups";
import { ApiError, read, viewer } from "../../../core/net";
import { button, mask, mount, tip } from "../../../ui";
import type { ButtonState, Handle } from "../../../ui/api";
import { avatar, badge, emptyState, failed, reorder, skeleton, swap } from "../../../ui/flow.shared";
import { textField } from "../../../ui/forms.shared";
import { iServer } from "../../../ui/icons";
import { blocked, costsRobux, normalizePs, psIdFromUrl, psStatus, psUrl, renewalLine, spends, type Change, type Ps, type PsUser } from "./model";

export const feature: Feature = { on: "servers.privatePage", pages: ["privateServer"], when: { near: "#content" } };

const CSS = `section{margin-bottom:var(--rx-s5);padding:var(--rx-s4);border:1px solid var(--rx-line);border-radius:var(--rx-r3);background:var(--rx-surface-1)}
.in{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--rx-s4)}
.head,.links,.edit,.acts{display:flex;flex-wrap:wrap;align-items:center;gap:var(--rx-s2) var(--rx-s3)}
.who{flex:1 1 220px;min-width:0}h2,.links,.facts{overflow-wrap:anywhere}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));gap:var(--rx-s3);margin:0}.facts dd{margin:0;color:var(--rx-text-strong);font-weight:600}
.edit{align-items:flex-start}.edit>:first-child{flex:0 1 320px;min-width:0}.edit,.acts{margin-bottom:var(--rx-s2)}
.people{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,240px),1fr));gap:var(--rx-s2) var(--rx-s4);margin-top:var(--rx-s2)}
.people li{display:flex;align-items:center;gap:var(--rx-s2);min-width:0}.people a{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`;
/** ms after a press in Roblox's form, or after a change of ours: by then Roblox has saved it. */
const SAVED = 2000;
/** ms between two looks when the user comes back to the tab. */
const BACK = 10_000;
/** ms after a renewal was paid here in which "expired" is taken for a late answer: a paid server runs for a month. */
const PAID = 3_600_000;
const LATE = "Roblox doesn't show your renewal yet, so nothing was changed. Try again in a moment.";
const BELOW = "You can still use Roblox's own form further down.";
const CONTROL = "button,a,input,select,textarea,label,summary,[role=button],[role=switch],[role=checkbox],[role=radio],[role=option],[role=menuitem]";

const put = (el: HTMLElement, text: string): void => { if (el.textContent !== text) el.textContent = text; };
const priceText = (price: number): string => Number.isNaN(price) ? "Unknown" : price ? `${robux(price)} a month` : "Free";
/** The kit can't change a button's kind later, and a new button would lose the focus. */
const danger = (b: Handle<ButtonState>, on: boolean): void => { b.el.classList.toggle("k-danger", on); b.el.classList.toggle("k-normal", !on); };

type View = { look(): void; /** The user came back to the tab. */ back(): void; draw(): void; /** The setting for changes was switched. */ rest(): void };

/** Renewals paid here, by server, with the subscription as we know it since. For the whole page: the address can go to another server and back. */
const paid = new Map<number, { until: number; sub: Ps["sub"] }>();
let current: View | null = null;

/** One server. `ctx.signal` ends with it, also when the same page goes on to another server. */
function view(ctx: Ctx, section: HTMLElement, id: number, me: number): View {
  const gone = () => ctx.signal.aborted, manages = () => ctx.get("servers.privateManage") === true;
  let state: "loading" | "lost" | "no" | "ready" = "loading", now!: Ps; // `now` is set as soon as the state is "ready"
  let turn = 0, running: Handle<ButtonState> | null = null, due = false, said = "";
  let settling: (() => void) | null = null; // runs for SAVED after a change: Roblox may still show the state from before it

  // ── the parts of the summary, made once: a new reading only changes what is different ──
  const box = h("div"), game = h("span"), name = mask(h("h2"), "servers"), links = h("div", { class: "links" }), status = h("span");
  const fact = (label: string) => { const dd = h("dd"); return { dd, el: h("div", null, h("dt", { class: "muted small" }, label), dd) }; };
  const renewal = fact("Renewal"), price = fact("Price"), friends = fact("Friends"), invite = fact("Invite link");
  mask(price.dd, "robux");
  const copyLink = button({ label: "Copy invite link", kind: "primary", size: "s", onPress: () => copying() });
  copyLink.el.dataset["do"] = "copy";
  const field = textField({ label: "Server name", hideLabel: true, size: "s", placeholder: "Server name", onInput: () => field.set({ error: null }), onSubmit: () => void rename() });
  mask(field.el, "servers");
  let written = ""; // what we last put into the name field
  const act = (what: string, press: () => unknown) => { const b = button({ label: "", size: "s", onPress: () => void press() }); b.el.dataset["do"] = what; return b; };
  const renameB = act("rename", () => rename()), activeB = act("active", () => run({ kind: "active", on: !now.active }, activeB));
  const friendsB = act("friends", () => run({ kind: "friends", on: !now.friendsAllowed }, friendsB)), renewB = act("renew", () => run({ kind: "renew", on: !renews(now) }, renewB));
  renameB.set({ label: "Rename" });
  const edit = h("div", null, h("div", { class: "edit" }, field.el, renameB.el), h("div", { class: "acts" }, activeB.el, friendsB.el, renewB.el));
  const repriced = h("p", null, "The price changed. To keep this server, renew it at the new price in Roblox's own form below.");
  const count = h("h3"), people = h("ul", { class: "people" }), nobody = h("p", { class: "muted" }, "Nobody yet. Add people in Roblox's own form below.");
  const line = h("p", { class: "muted small", role: "status" });
  const summary = h("div", { class: "in" }, h("div", { class: "head" }, game, h("div", { class: "who" }, name, links), status, copyLink.el),
    h("dl", { class: "facts" }, renewal.el, price.el, friends.el, invite.el), repriced, edit, h("div", null, count, people, nobody), line);
  section.replaceChildren(box);

  const renews = (p: Ps) => p.sub.active && !p.sub.expired;
  type Card = { el: HTMLElement; remove: Handle<ButtonState>; fill(u: PsUser): void };
  const cards = new Map<number, Card>();
  function card(first: PsUser): Card {
    const picture = (src: string | null) => mask(avatar({ name: user.display, src, size: 32 }), "friends");
    let user = first, pic = picture(null);
    const link = mask(h("a", { href: `/users/${first.id}/profile` }), "friends"), remove = act("remove", () => run({ kind: "remove", user }, remove));
    remove.set({ label: "Remove" }); danger(remove, true);
    void thumb(ctx, "users/avatar-headshot", first.id).then((src) => { if (!src || gone()) return; const next = picture(src); pic.replaceWith(next); pic = next; }).catch(() => {});
    return { el: h("li", { "data-uid": first.id }, pic, link, remove.el), remove, fill(u) {
      user = u;
      const shown = u.display || u.name || `Player ${u.id}`;
      put(link, shown); tip(link, "friends", u.name ? `@${u.name}` : ""); remove.el.setAttribute("aria-label", `Remove ${shown}`);
    } };
  }

  let gameKey = "", iconOf = -1, stateKey = "";
  function drawGame({ game: g }: Ps): void {
    const key = JSON.stringify(g);
    if (key === gameKey) return;
    gameKey = key;
    const title = g.name || "Unknown game", to = `/games/${g.rootPlaceId}`;
    links.replaceChildren(...(g.rootPlaceId ? [h("a", { href: to }, title), h("a", { href: `${to}#!/game-instances` }, "Server list")] : [h("span", null, title)])); // no place: a link would lead nowhere
    if (iconOf === g.id) return;
    iconOf = g.id;
    const icon = (src: string | null) => { const el = avatar({ name: title, src, size: 56 }); el.style.borderRadius = "var(--rx-r2)"; game.replaceChildren(el); };
    icon(null);
    if (g.id) void thumb(ctx, "games/icons", g.id).then((src) => { if (src && !gone() && iconOf === g.id) icon(src); }).catch(() => {});
  }

  function draw(): void {
    if (state !== "ready" || gone()) return;
    const p = now = kept(now), may = manages(), { expired } = p.sub, s = psStatus(p);
    drawGame(p);
    put(name, p.name.trim() || "Private server");
    if (stateKey !== s.label) { stateKey = s.label; status.replaceChildren(badge(s.label, { tone: s.tone })); }
    put(renewal.dd, renewalLine(p)); put(price.dd, priceText(p.sub.price));
    put(friends.dd, p.friendsAllowed ? "All friends can join" : "Only if you allow them"); put(invite.dd, p.link ? "Ready to copy" : "None yet");
    copyLink.set({ disabled: !p.link });
    edit.hidden = !may; repriced.hidden = !p.sub.priceChanged;
    const show = (b: Handle<ButtonState>, on: boolean, label?: string) => { b.el.hidden = !on; b.set({ ...(label ? { label } : {}), busy: running === b, disabled: !!running && running !== b }); };
    show(renameB, true);
    show(activeB, !expired, p.active ? "Turn off" : "Turn on"); danger(activeB, p.active);
    show(friendsB, !expired, p.friendsAllowed ? "Disallow friends" : "Allow friends");
    show(renewB, costsRobux(p) && !p.sub.priceChanged, renews(p) ? "Stop renewal" : "Renew"); danger(renewB, renews(p));

    put(count, `Allowed players (${p.users.length})`); nobody.hidden = p.users.length > 0;
    const old = [...cards.keys()].join(), stay = new Map(p.users.map((u) => [u.id, u]));
    for (const uid of [...cards.keys()]) if (!stay.has(uid)) cards.delete(uid);
    const order = [...stay.values()].map((u): [number, Card] => { const c = cards.get(u.id) ?? card(u); c.fill(u); show(c.remove, may && !expired); return [u.id, c]; });
    cards.clear(); for (const [uid, c] of order) cards.set(uid, c); // kept in the order shown
    if (old !== [...cards.keys()].join()) {
      const els = order.map(([, c]) => c.el);
      void reorder(people, () => { // whoever stays is not touched: moving a card would take its focus
        for (const el of [...people.children]) if (!els.includes(el as HTMLElement)) el.remove();
        els.forEach((el, i) => { if (people.children[i] !== el) people.insertBefore(el, people.children[i] ?? null); });
      });
    }
    put(line, said || (may ? "Every change asks you first." : "Read-only. To change things here, turn on \"Edit from the server summary\" in ROXTRA's settings."));
  }

  /** `sent`: the name a rename just sent. `yes`: Roblox took it, maybe in another form. What else was typed in the field stays. */
  function show(p: Ps, sent?: string, yes = false): void {
    now = p; state = "ready"; remember(p);
    const typed = field.input.value;
    if (typed === written || (typed.trim() === sent && (yes || sent === p.name))) field.set({ value: p.name, error: null });
    written = p.name;
    draw();
  }

  // ── reading ──
  const ask = (): Promise<Ps> => read(ctx, psUrl(id), { fresh: true, private: true, retry: false, parse(raw) {
    const p = normalizePs(raw);
    if (p?.id !== id) throw new Error("Roblox's answer has parts missing");
    return p;
  } });
  async function load(): Promise<void> {
    if (gone() || state === "ready") return;
    const mine = ++turn, late = () => gone() || mine !== turn;
    state = "loading";
    void swap(box, skeleton("text", { count: 9, height: 16 }));
    try {
      const p = await ask();
      if (late()) return;
      show(kept(p)); void swap(box, summary);
    } catch (e) {
      if (late()) return;
      const code = e instanceof ApiError ? e.status : 0;
      state = [400, 403, 404].includes(code) ? "no" : "lost";
      void swap(box, state === "no" ? emptyState({ icon: iServer, title: code === 403 ? "This private server isn't yours" : "No private server here", text: `${code === 403 ? "Only its owner can see its settings." : "It doesn't exist, or private servers are turned off for this game."} ${BELOW}` })
        : [failed("Couldn't load this private server.", e, () => void load()), h("p", { class: "muted small", style: { marginTop: "12px" } }, BELOW)]);
    }
  }
  /** Reads the server again, and shows it unless something newer was read or changed meanwhile. Null: it can't be read, and nothing changes. */
  async function again(): Promise<Ps | null> {
    const mine = ++turn, early = !!settling;
    if (early) due = true; // a Copy right after a change: its link is used, and the summary follows with the owed reading
    const answer = await ask().catch(() => null), p = answer && kept(answer);
    if (p && !early && !gone() && mine === turn && !running && JSON.stringify(p) !== JSON.stringify(now)) show(p);
    return p;
  }
  function look(): void {
    if (gone() || state !== "ready") return;
    if (running || settling) due = true; else void again();
  }
  /** Never back to "Expired" and its button just after paying: that invites a second payment. */
  function kept(p: Ps): Ps {
    const known = paid.get(id);
    return known && p.sub.expired && Date.now() < known.until ? { ...p, sub: known.sub } : p;
  }
  function remember({ sub }: Ps, until = paid.get(id)?.until): void { if (until && !sub.expired) paid.set(id, { until, sub }); }

  // ── presses ──
  async function copying(): Promise<void> {
    if (state !== "ready") return;
    const fresh = again(); // the link may be new since the last reading
    copyLink.set({ busy: true });
    try { await (await import("./io")).copyInvite(ctx, fresh, copyLink); } finally { copyLink.set({ busy: false }); }
  }
  /** Every refused name is told at the field. */
  const wrong = (why: string): void => { said = ""; draw(); field.set({ error: why }); };
  function rename(): Promise<void> | void {
    if (state !== "ready" || running || !manages()) return;
    const c: Change = { kind: "name", name: field.input.value }, no = blocked(now, c);
    if (no) return wrong(no);
    return run(c, renameB);
  }
  async function run(c: Change, b: Handle<ButtonState>): Promise<void> {
    if (state !== "ready" || running || !manages() || gone()) return;
    settling?.(); settling = null;
    running = b; turn++; draw(); // a reading that began before this is late now
    let next: Ps | null = null, text = "", refused = false, yes = false, late = false;
    const costs = spends(c) || (c.kind === "active" && c.on);
    // "expired" after a renewal paid here is no answer to act on: null stops a second payment, also when the first one ended behind an open question
    const reader = async (): Promise<Ps | null> => { const p = await ask(); late = costs && kept(p) !== p; return late ? null : p; };
    try {
      const r = await (await import("./io")).change(ctx, "servers.privateManage", now, c, me, reader);
      if (r.state !== "cancelled") { next = r.server; refused = r.state === "refused"; yes = r.state === "done"; text = refused && late ? LATE : r.text; }
    } catch {
      due = true;
      text = `Something went wrong, and it isn't clear whether this change worked.${costs ? " Check your transactions before you try again." : " Check the server before you try again."}`;
    }
    if (next) { next = kept(next); remember(next, spends(c) && renews(next) ? Date.now() + PAID : undefined); }
    if (gone()) return current?.draw(); // the same server may be shown again, still with its Renew
    running = null; turn++; said = text;
    if (next) show(next, c.kind === "name" ? c.name.trim() : undefined, yes); else draw();
    if (refused && c.kind === "name" && manages()) wrong(text); // switched off meanwhile: the field is hidden, so the line says it
    settling = ctx.after(SAVED, () => { settling = null; if (due) { due = false; look(); } });
  }

  void load();
  return { look, draw, back: () => { if (state === "lost") void load(); else look(); }, rest: () => { said = ""; draw(); } };
}

export const start: Start = (ctx) => {
  const me = viewer();
  if (!me) return;
  let shown: number | null = null, end: AbortController | null = null, host: HTMLElement | null = null, section!: HTMLElement;
  /** The page can go on to another server with only its address changing. */
  const follow = (url: URL | Location) => {
    const id = psIdFromUrl(url.pathname, url.search);
    if (id === shown) return;
    end?.abort(); current = null; shown = id;
    if (host) host.hidden = !id;
    if (!id) return;
    if (!host) {
      host = h("div", { id: "rx-ps" }); section = h("section", { "aria-label": "ROXTRA private server summary" });
      ctx.place(host, { at: "#content", where: "first" });
      mount(host, { css: CSS, signal: ctx.signal }).box.append(section);
    }
    end = new AbortController();
    current = view({ ...ctx, signal: AbortSignal.any([ctx.signal, end.signal]) }, section, id, me);
  };
  ctx.url(follow);
  ctx.watch(["servers.privateManage"], () => current?.rest());
  ctx.watch(["ui.dateFormat"], () => current?.draw());
  ctx.back(BACK, () => current?.back());
  // Roblox's form saves without a reload and tells nobody
  let wait: (() => void) | null = null;
  ctx.on(document, "click", (e) => {
    const at = e.target;
    if (!e.isTrusted || !(at instanceof Element) || at === host || !at.closest(CONTROL)) return;
    wait?.(); wait = ctx.after(SAVED, () => current?.look());
  }, { capture: true, passive: true });
  follow(location);
};
