// The Accounts page: the saved accounts, and everything about them that the small window on Roblox can't do.
// The worker decides and checks; this page asks, shows, and makes the user confirm what can't be undone. It never holds a saved login.
import { hides } from "../../../core";
import { back } from "../../../core/again";
import { many } from "../../../core/format";
import { saveSettings } from "../../../core/settings/save";
import { settingsReady, watchSettings } from "../../../core/settings/store";
import { button, enter, h, icon, iconButton, mask, mount } from "../../../ui";
import { avatar, badge, collapse, disclosure, emptyState, reorder, skeleton, swap } from "../../../ui/flow.shared";
import { colorField, textField } from "../../../ui/forms.shared";
import { iCheck, iEdit, iGrip, iLock, iPeople, iRefresh, iTrash, iWarn } from "../../../ui/icons";
import { sortable } from "../../../ui/list.shared";
import { ownPage } from "../../../ui/own-page";
import { toast } from "../../../ui/toast.shared";
import { confirm, openDialog } from "../../../ui/window.shared";
import { maskOwnPage } from "../../look/public";
import { pageHead } from "../../settings-ui/public";
import { ask, LEAVE, type PublicAccount, type Question, type Refusal, type State, unlock, type Who } from "../link";
import { moderationLink } from "../moderationLink";
import CSS from "./accounts.view.css";

ownPage();
type Button = ReturnType<typeof button>;
type Saved = { action: "added" | "updated"; account: PublicAccount };
const who = (a: Who) => `${a.displayName || a.name} (@${a.name})`;
/** Streamer mode: names on the page are masked, and stay so when it goes on or off. Messages, confirms and tooltips must be readable, so there
 *  the name is left out instead. */
const own = <E extends HTMLElement>(el: E): E => mask(el, "ownName");
const named = (a: Who) => hides("ownName") ? "this account" : who(a);
const host = h("div");
document.body.append(host);
const { box, signal } = mount(host, { css: CSS });

// ── state, and one action at a time ──
let st: State | null = null, broken = "", damaged = false, checking = false, busy = false, again = 0, shown = "", main: Main | null = null, running: Promise<void> | null = null;
const alert = h("div", { "aria-live": "assertive" }), view = h("div");
let last: ReturnType<typeof toast> | null = null;
const said = (text: string) => { last?.close(); last = toast({ text, kind: "good" }); }; // only the newest counts
let unsure = false; // the message on top is about a check: the next good check takes it away
function problem(e: Refusal | null, check = false): void {
  unsure = check;
  if (!e) { if (alert.firstElementChild) void collapse(alert, false); return; }
  alert.replaceChildren(h("p", { class: "bad line", id: "ax-msg", role: "alert" }, icon(iWarn), h("span", null, e.message, " ", e.code === "moderated" ? moderationLink() : null)));
  alert.hidden = true; void collapse(alert, true);
}
/** `check`: also ask Roblox who is signed in. The stored list shows at once either way. Asked anyway when the list wasn't on screen yet, or
 *  when the login in the browser isn't the saved one of the account shown. */
let masked = false;
async function refresh(check: boolean): Promise<void> {
  try {
    await settingsReady();
    if (!masked) { masked = true; maskOwnPage(); watchSettings((changed) => { if (changed("streamer.preset") || changed("streamer.p.ownName")) draw(); }); } // no name is drawn before we know whether to mask it
    const s = await ask<State>("state", { check: false }), was = st;
    broken = "";
    const open = s.enabled && s.unlocked && s.locked && !s.recovery;
    checking = open && (check || shown !== "main" || s.likely !== was?.current?.userId);
    st = { ...s, current: checking && (s.likely || !s.signedIn) ? null : was?.current ?? null }; // not saved: nothing says it is another one now, so it stays while Roblox is asked
    draw();
    if (checking) st = await ask<State>("state");
    if (unsure) problem(null);
    if (!checking) return;
  } catch (e) {
    const { code, message } = e as Refusal;
    damaged = code === "damaged";
    if (damaged || !st) broken = message; else { if (checking) st = { ...st, current: null }; problem(e as Refusal, true); }
  } finally { checking = false; }
  draw();
}
/** Runs one action, after the one that is running, then shows what is true now. The message of a failure stays until the next good action. */
async function act(b: Button | null, run: () => Promise<string | void>, o: { check?: boolean; quiet?: boolean } = {}): Promise<boolean> {
  if (b?.el.hasAttribute("aria-busy")) return false; // Enter twice in its form
  b?.set({ busy: true });
  while (busy) await running;
  let good = true, done = () => {};
  busy = true; running = new Promise<void>((ok) => { done = ok; });
  try { const text = await run(); problem(null); if (text) said(text); } catch (e) { good = false; problem(e as Refusal); }
  if (!o.quiet) await refresh(o.check ?? false);
  busy = false; done(); b?.set({ busy: false });
  return good;
}
const press = (label: string, id: string, run: (b: Button) => void, o: { kind?: "primary" | "normal" | "quiet" | "danger"; size?: "s"; icon?: string; disabled?: boolean } = {}): Button => {
  const b: Button = button({ label, ...o, onPress: () => run(b) });
  b.el.id = id;
  return b;
};
const secret = (label: string, id: string, onSubmit: () => void) => { const f = textField({ label, type: "password", maxLength: 200, onSubmit, onInput: () => f.set({ error: null }) }); f.input.id = id; return f; };

// ── the whole page is one thing: off, no passphrase, locked, an unfinished check, or a vault we can't read ──
const gate = (o: { id: string; icon: string; title: string; text: (string | null)[]; body: HTMLElement[]; more?: HTMLElement | null }) =>
  h("section", { class: "gate", id: o.id }, h("span", { class: "sign" }, icon(o.icon, 28)), h("h2", null, o.title), o.text.map((t) => t && h("p", { class: "muted" }, t)), h("div", { class: "do" }, o.body), o.more);

const offView = () => gate({ id: "ax-off", icon: iPeople, title: "The account switcher is off", text: ["Turn it on to save the logins of Roblox accounts you own on this device, and to switch between them when you click.", "Turning it off later does not erase saved accounts."],
  body: [press("Turn it on", "ax-enable", (b) => void act(b, () => saveSettings({ "accounts.enabled": true }), { check: true }), { kind: "primary" }).el] });

function firstView(): HTMLElement {
  const go = () => {
    if (one.input.value !== two.input.value) { two.set({ error: "The two passphrases are different." }); return; }
    void act(ok, async () => { await ask("setLock", { pass: one.input.value }); return "Passphrase set. Your saved logins are encrypted."; }, { check: true });
  };
  const one = secret("New passphrase", "ax-pass1", () => two.input.focus()), two = secret("Repeat it", "ax-pass2", go), ok = press("Set passphrase", "ax-setlock", go, { kind: "primary" });
  return gate({ id: "ax-lock", icon: iLock, title: "Set a passphrase first", text: [
    st?.accounts.length ? "Your saved logins are not encrypted yet. Setting a passphrase encrypts them all. None are deleted." : "ROXTRA never saves a login without one. It encrypts your saved accounts on this device.",
    "At least 8 characters. Nobody can recover it: if you forget it, the only way out is to erase all saved accounts."], body: [one.el, two.el, ok.el] });
}
function lockedView(): HTMLElement {
  let sent = "";
  const go = () => {
    sent = pass.input.value;
    void act(ok, async () => {
      try { await unlock(ask, () => sent); } catch (e) {
        if ((e as Refusal).code !== "wrong") throw e;
        if (pass.input.value === sent) { pass.set({ error: (e as Error).message }); (pass.input as HTMLInputElement).select(); } // typed on since: nobody has checked that yet
      }
    }, { check: true });
  };
  const pass = secret("Passphrase", "ax-unlock-pass", go), ok = press("Unlock", "ax-unlock", go, { kind: "primary" });
  return gate({ id: "ax-locked", icon: iLock, title: "Locked", text: [st?.pendingRecovery ? "Unlock to finish an account check that was interrupted." : "Enter your passphrase. Your accounts stay unlocked until you close the browser or ROXTRA is updated."], body: [pass.el, ok.el],
    more: st?.pendingRecovery && !st.resetTicket ? null : press("Forgot it? Erase and start over", "ax-reset-recovery", (b) => void erase(b, st?.resetTicket), { kind: "quiet", size: "s" }).el });
}
function recoveryView(q: Question): HTMLElement {
  const answer = (action: "restore" | "discard") => async (b: Button) => {
    const back = action === "restore";
    if (!await confirm({ title: back ? "Restore the previous login?" : "Discard the login backup?", danger: true, confirm: back ? "Restore previous login" : "Discard backup",
      body: back ? "This replaces the login in every Roblox tab. If the current login is not saved, you may lose access to it. The previous login may have expired." : "This deletes the backup for good and leaves the browser as it is. You may need to log in again to use the previous account." })) return;
    await act(b, async () => { await ask("resolveRecovery", { ticket: q.ticket, action }); return back ? "Previous login restored. Reload your Roblox tabs." : "Backup discarded. Your browser login is unchanged."; }, { check: true });
  };
  const restore = answer("restore"), discard = answer("discard");
  return gate({ id: "ax-recovery", icon: iWarn, title: "An account check was interrupted", text: [q.canRestore
    ? `${q.signedIn ? "The browser login changed." : "This browser is logged out."} ROXTRA kept the previous login. You can decide later: just close this page.`
    : "No previous login can be restored. A temporary login may still be active. Discarding the backup leaves the browser as it is."],
  body: [q.canRestore ? press("Restore previous login", "ax-restore", (b) => void restore(b), { kind: "primary" }).el : null, press("Discard backup", "ax-discard", (b) => void discard(b)).el].filter((x) => x !== null),
  more: press("Lock now", "ax-locknow", (b) => void lockNow(b), { kind: "quiet", size: "s" }).el });
}
const brokenView = () => gate({ id: "ax-damaged", icon: iWarn, title: damaged ? "Your saved accounts can't be read" : "Something went wrong", text: [broken, damaged ? "Nothing was changed. A newer version of ROXTRA may still be able to read them, so try an update first." : null],
  body: [press("Try again", "ax-retry", (b) => void act(b, async () => {}, { check: true }), { kind: "primary" }).el], more: damaged ? press("Erase everything", "ax-wipe", (b) => void erase(b), { kind: "quiet", size: "s" }).el : null });

const lockNow = (b: Button) => act(b, async () => { await ask("lockNow"); return "Locked"; });
async function erase(b: Button, ticket?: string): Promise<void> {
  if (!await confirm({ title: ticket ? "Erase accounts and recovery backup?" : "Erase all saved accounts?", danger: true, word: "ERASE", confirm: "Erase everything", body: ticket
    ? "You lose all saved accounts, the passphrase and the backup from the interrupted check. The login in your browser may be a temporary one. It stays as it is, and the previous one can't be restored afterwards."
    : "This removes every saved account, its login and the passphrase from this browser. It does not sign you out of Roblox and changes no account." })) return;
  await act(b, async () => { await ask(ticket ? "resetRecovery" : "wipe", { ticket }); return ticket ? "Saved accounts and backup erased. Your browser login is unchanged." : "Everything was erased"; });
}

// ── the accounts ──
type Line = { el: HTMLElement; a: PublicAccount; set(a: PublicAccount, now: boolean): void };
type Main = { el: HTMLElement; update(): void };

/** The account in the browser isn't saved, so switching could lose it. */
function askSave(cur: Who | null): Promise<"save" | "force" | null> {
  return new Promise((resolve) => {
    let answer: "save" | "force" | null = null;
    const pick = (a: typeof answer) => () => { answer = a; d.close(); };
    const d = openDialog({ title: "Save your current account first?", size: "s", closed: true, onClose: () => resolve(answer),
      body: cur ? h("p", null, "You are logged in as ", own(h("span", null, who(cur))), ", and that account is not saved here. If you switch now, you may need its password to get back.") : "ROXTRA couldn't tell which account is logged in. If you switch now, you may need its password to get back.",
      actions: [button({ label: "Switch without saving", onPress: pick("force") }).el, ...(cur ? [button({ label: "Save and switch", kind: "primary", onPress: pick("save") }).el] : [])] });
  });
}
async function switchTo(b: Button, a: PublicAccount, asked = false): Promise<void> {
  const cur = st?.current ?? null, unsaved = !!cur && !st!.accounts.some((x) => x.userId === cur.userId);
  const how = unsaved || asked ? await askSave(cur) : "";
  if (how === null || (how === "force" && !await confirm(LEAVE))) return;
  let ask2: Refusal | null = null;
  await act(b, async () => {
    if (how === "save") await ask("saveCurrent", { from: cur?.userId });
    try {
      const r = await ask<Who & { reloaded: number }>("switch", { id: a.id, force: how === "force", from: cur?.userId ?? null });
      return `Switched to ${named(r)}. ${r.reloaded ? "Your Roblox tabs were reloaded." : "Opened Roblox."}`;
    } catch (e) { if ((e as Refusal).code !== "unsaved") throw e; ask2 = e as Refusal; }
    return undefined;
  }, { check: true });
  if (ask2 && st) { st = { ...st, current: (ask2 as Refusal).current ?? null }; await switchTo(b, a, true); } // somebody else signed in since this page was drawn
}

function line(first: PublicAccount): Line {
  const face = h("span", { class: "face" }), name = h("div", { class: "who" }), marks = h("span", { class: "marks" });
  const grip = h("button", { type: "button", class: "grip", "data-rx-grip": true }, icon(iGrip));
  const go = button({ label: "Switch", size: "s", onPress: () => void switchTo(go, l.a) });
  go.el.classList.add("ax-switch");
  const edit = iconButton({ icon: iEdit, label: "Edit", size: "s", pressed: false, onPress: () => toggle(!!fold.hidden) });
  const save = (p: object) => void act(null, async () => { try { await ask("patch", { id: l.a.id, ...p }); } catch (e) { drawn = ""; throw e; } }); // not saved: the row is drawn again with what is
  const label = textField({ label: "Label", maxLength: 24, placeholder: "For example Main", onSubmit: () => label.input.blur(), onSave: (v) => save({ label: v }) });
  label.input.classList.add("ax-label");
  let wait = 0;
  const color = colorField({ label: "Color", value: first.color, onChange: (hex) => { clearTimeout(wait); wait = window.setTimeout(() => save({ color: hex }), 300); } });
  const remove = button({ label: "Remove", icon: iTrash, kind: "danger", onPress: async () => {
    if (!await confirm({ title: `Remove ${named(l.a)}?`, danger: true, confirm: "Remove it", body: "This erases the saved login of this account from this device. It does not sign you out of Roblox and does not change the account. You can save it again later." })) return;
    void act(remove, async () => { await ask("remove", { id: l.a.id }); return `Removed ${named(l.a)}`; });
  } });
  remove.el.classList.add("ax-remove");
  const fold = h("div", { class: "fold", hidden: true }, h("div", { class: "edit" }, label.el, h("div", null, h("div", { class: "cap" }, "Color"), color.el), remove.el));
  const toggle = (open: boolean) => { edit.set({ pressed: open }); void collapse(fold, open); if (open) label.input.focus({ preventScroll: true }); };
  const el = h("li", { class: "ax-row", "data-id": first.id, "data-user": first.userId }, h("div", { class: "top" }, grip, face, name, marks, go.el, edit.el), fold);
  let drawn = "", pic = "";
  const l: Line = { el, a: first, set(a, now) {
    l.a = a;
    const next = JSON.stringify([a, now, hides("ownName")]);
    if (next === drawn) return;
    drawn = next;
    if (pic !== a.avatar + a.displayName) { pic = a.avatar + a.displayName; face.replaceChildren(own(avatar({ name: a.displayName || a.name, src: a.avatar || null, size: 44 }))); }
    face.style.setProperty("--c", a.color);
    name.replaceChildren(own(h("b", null, a.label || a.displayName || a.name)), own(h("span", { class: "muted" }, a.label ? who(a) : "@" + a.name)));
    marks.replaceChildren(...(now ? [badge("Logged in now", { tone: "good", icon: iCheck })] : []), ...(a.unverified ? [badge("Not checked yet", { tone: "warn" })] : []));
    grip.setAttribute("aria-label", `Move ${who(a)}`); grip.title = "Drag to move. On the keyboard: Space, then the arrows";
    go.el.setAttribute("aria-label", `Switch to ${who(a)}`); go.el.hidden = now;
    edit.set({ label: `Edit ${named(a)}` });
    // never under the user's fingers
    if (!label.input.matches(":focus")) label.set({ value: a.label });
    if (!color.el.contains((color.el.getRootNode() as ShadowRoot).activeElement)) color.set({ value: a.color });
  } };
  return l;
}

function mainView(): Main {
  // who is signed in, and Save while that account isn't saved: then it is the one filled button
  const now = h("div", { class: "now", id: "ax-current" }), nowText = h("div", { class: "who", id: "ax-cur" });
  const keep = (b: Button) => void act(b, async () => { const r = await ask<Saved>("saveCurrent", { from: st?.current?.userId }); return `${r.action === "added" ? "Saved" : "Updated"} ${named(r.account)}`; }, { check: true });
  const save = press("Save", "ax-save-cur", keep, { kind: "primary" }), renew = press("Update", "ax-update-cur", keep); // an imported login is never replaced without being asked; every other one follows by itself
  const recheck = iconButton({ icon: iRefresh, label: "Check again", onPress: () => void act(null, async () => {}, { check: true }) });
  recheck.el.id = "ax-refresh";
  now.append(h("span", { class: "face" }), nowText, save.el, renew.el, recheck.el);

  const ul = h("ul", { id: "ax-list", "aria-label": "Saved accounts" }), count = h("span", { class: "muted num" }), none = h("div"), odd = h("div"), lines = new Map<string, Line>();
  sortable(ul, { grip: "[data-rx-grip]", label: (el) => el.querySelector("b")?.textContent ?? "Account", signal, onMove: (_, to) => {
    const ids = [...ul.children].map((li) => li.getAttribute("data-id")), id = ids[to];
    if (id) void act(null, async () => { await ask("move", { id, to }); }); // a refusal draws the old order again
  } });

  const el = h("div", { class: "main" }, now, h("section", null, h("div", { class: "head" }, h("h2", null, "Saved accounts"), count, h("span", { class: "gap" }), press("Lock now", "ax-locknow", (b) => void lockNow(b), { size: "s", icon: iLock }).el),
    ul, none, odd, h("p", { class: "muted small tip" }, "Switching reloads your Roblox tabs. Don't log out on Roblox: that ends the saved login too. Use Add an account in the window on Roblox instead.")),
  h("section", { class: "more" }, addPart(), passPart(), backupPart()));
  let shown = "";
  function update(): void {
    const s = st!, cur = s.current ?? (checking ? s.accounts.find((a) => a.userId === s.likely) : undefined) ?? null, saved = cur && s.accounts.find((a) => a.userId === cur.userId);
    const text = checking && !cur && s.signedIn ? null : cur ? [own(h("b", null, cur.displayName || cur.name)), h("span", { class: "muted" }, "Logged in now as ", own(h("span", null, "@" + cur.name)), !saved ? ". Save it before you switch, so you can come back." : saved.unverified ? ". The saved login was never checked. Update replaces it with the one in use." : "")]
      : s.signedIn ? [h("b", null, "Not sure who is logged in"), h("span", { class: "muted" }, "Roblox did not say, or the login has expired. You can still switch to a saved account.")]
        : [h("b", null, "Nobody is logged in"), h("span", { class: "muted" }, "Switch to a saved account, or log in on roblox.com and come back to save it.")];
    const key = JSON.stringify([cur, saved?.avatar, saved?.unverified, s.signedIn, checking && !cur]);
    if (key !== shown) {
      shown = key;
      now.firstElementChild!.replaceChildren(cur ? own(avatar({ name: cur.displayName || cur.name, src: saved?.avatar || null, size: 56 })) : text ? avatar({ name: "?", size: 56 }) : skeleton("circle", { width: 56 }));
      nowText.replaceChildren(...(text ?? [skeleton("text", { count: 2, width: 180 })]));
      if (text) void enter(nowText, { from: "fade" });
    }
    save.el.hidden = !cur || !!saved || checking; renew.el.hidden = !saved?.unverified || checking;
    recheck.set({ disabled: checking });
    count.textContent = `${s.accounts.length} of ${s.max}`;
    const change = () => {
      const keep = new Set(s.accounts.map((a) => a.id));
      for (const [id, l] of lines) if (!keep.has(id)) { l.el.remove(); lines.delete(id); }
      s.accounts.forEach((a, i) => { const l = lines.get(a.id) ?? line(a); lines.set(a.id, l); l.set(a, a.userId === cur?.userId); if (ul.children[i] !== l.el) ul.insertBefore(l.el, ul.children[i] ?? null); });
    };
    if (ul.isConnected) void reorder(ul, change); else change();
    none.replaceChildren(...(s.accounts.length ? [] : [emptyState({ icon: iPeople, title: "No saved accounts yet", text: "Log in to Roblox as one of your accounts, then press Save above." })]));
    odd.replaceChildren(...(s.unreadable ? [h("p", { class: "line" }, icon(iWarn), h("span", null, `${s.unreadable} more ${s.unreadable === 1 ? "entry" : "entries"} can't be read. ROXTRA keeps ${s.unreadable === 1 ? "it" : "them"} untouched.`), press("Delete", "ax-drop", (b) => void drop(b), { kind: "quiet", size: "s" }).el)] : []));
  }
  return { el, update };
}
async function drop(b: Button): Promise<void> {
  if (await confirm({ title: "Delete the entries that can't be read?", danger: true, confirm: "Delete them", body: "A newer version of ROXTRA might still be able to read them. This can't be undone. Your other accounts stay." }))
    await act(b, async () => { await ask("dropUnreadable"); return "Deleted"; });
}

// ── what most people never need, closed ──
const part = (id: string, label: string, body: () => HTMLElement[]) => { const d = disclosure({ label, body: () => h("div", { class: "part" }, body()) }); d.el.id = id; return d.el; };
const warn = (...text: string[]) => h("p", { class: "line warn" }, icon(iWarn), h("span", null, ...text));

type Preview = { ticket: string; info: Who & { avatar?: string }; already: boolean; full: boolean };
const addPart = () => part("ax-add", "Add by cookie", () => {
  const found = h("div"), field = textField({ label: "The .ROBLOSECURITY value", type: "password", placeholder: "Paste it here", onSubmit: () => check(), onInput: () => { field.set({ error: null }); } });
  field.input.id = "ax-cookie"; field.input.removeAttribute("maxlength");
  const go = press("Check this cookie", "ax-check", () => check());
  const clear = () => { void collapse(found, false); };
  const check = () => void act(go, async () => {
    clear();
    const p = await ask<Preview>("preview", { cookie: field.input.value });
    field.set({ value: "" });
    const yes = press(p.full ? "The list is full" : "Save this account", "ax-confirm-add", async (b) => {
      if (!await confirm({ title: `Save ${named(p.info)}?`, confirm: "It is my account. Save it", body: "This stores a login for this account on this device. Only save an account that is yours. You can remove it again at any time." })) return;
      await act(b, async () => { const r = await ask<Saved>("confirmAdd", { ticket: p.ticket }); return `${r.action === "added" ? "Saved" : "Updated"} ${named(r.account)}`; });
      clear();
    }, { kind: "primary", disabled: p.full });
    const no = press("Cancel", "ax-cancel-add", (b) => void act(b, async () => { await ask("cancelPending", { ticket: p.ticket }); clear(); }), { kind: "quiet" });
    found.replaceChildren(h("div", { class: "found", id: "ax-preview" }, own(avatar({ name: p.info.displayName || p.info.name, src: p.info.avatar || null, size: 44 })), h("div", { class: "who" }, own(h("b", null, who(p.info))), h("span", { class: "muted" }, p.already ? "Already saved. This replaces its saved login." : "Roblox says this login belongs to this account.")), no.el, yes.el));
    found.hidden = true; void collapse(found, true);
  });
  found.hidden = true;
  return [h("p", null, "Logging in to Roblox and pressing Save is safer. Use this only when you can't."),
    warn("This cookie is a login. Whoever has it is that account, without a password or a 2-step check. Only paste one of your own accounts, never one somebody sent you."), field.el, h("div", { class: "row" }, go.el), found];
});
const passPart = () => part("ax-pass", "Change the passphrase", () => {
  const go = () => void act(ok, async () => {
    if (next.input.value !== twice.input.value) { twice.set({ error: "The two passphrases are different." }); return undefined; }
    await ask("changeLock", { old: old.input.value, pass: next.input.value });
    for (const f of [old, next, twice]) f.set({ value: "" });
    return "Passphrase changed";
  });
  const old = secret("Current passphrase", "ax-old", () => next.input.focus()), next = secret("New passphrase", "ax-new1", () => twice.input.focus()), twice = secret("Repeat the new one", "ax-new2", go), ok = press("Change passphrase", "ax-change", go);
  return [h("p", { class: "muted" }, "Your logins are encrypted with it (AES-256-GCM, key from PBKDF2). ROXTRA stores it nowhere."), old.el, next.el, twice.el, h("div", { class: "row" }, ok.el)];
});
const FILE = "The file holds logins in plain text, even with a passphrase set. Anyone who gets it can log in as these accounts. Never upload, send or share it, and delete it when you are done.";
const backupPart = () => part("ax-backup", "Backup and erase", () => {
  const file = h("input", { type: "file", accept: "application/json,.json", hidden: true, id: "ax-file" });
  const out = press("Export accounts", "ax-export", async (b) => {
    if (!await confirm({ title: "Export accounts?", body: FILE, word: "EXPORT", confirm: "Export the file", danger: true })) return;
    await act(b, async () => {
      const r = await ask<{ text: string; count: number; skipped: string[] }>("exportAll"), url = URL.createObjectURL(new Blob([r.text], { type: "application/json" }));
      h("a", { href: url, download: "roxtra-accounts.json" }).click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      return `Exported ${many(r.count, "account")}.${r.skipped.length ? ` Not in the file, because the saved login can't be opened: ${hides("ownName") ? many(r.skipped.length, "account") : r.skipped.join(", ")}.` : ""} Keep the file secret.`;
    });
  });
  const into = press("Import accounts", "ax-import", async () => {
    if (await confirm({ title: "Import accounts?", body: `Only import a file you made yourself. Accounts you already have stay as they are. Each new one is checked with Roblox when you first switch to it. ${FILE}`, word: "IMPORT", confirm: "Choose the file", danger: true })) { file.value = ""; file.click(); }
  });
  file.addEventListener("change", () => {
    const f = file.files?.[0];
    if (f) void act(into, async () => {
      if (f.size > 2_000_000) throw new Error("That file is too big to be an accounts export.");
      const r = await ask<{ added: number; duplicates: number; skipped: number }>("importAll", { text: await f.text() });
      return `Imported ${r.added} new.${r.duplicates ? ` Kept ${many(r.duplicates, "existing account")} unchanged.` : ""}${r.skipped ? ` Skipped ${r.skipped} that can't be used or don't fit.` : ""} Delete the file now.`;
    });
  });
  return [h("p", { class: "muted" }, "An export is a plain-text list of logins. Treat it like a list of passwords."), h("div", { class: "row" }, out.el, into.el, h("span", { class: "gap" }), press("Erase everything", "ax-wipe", (b) => void erase(b), { kind: "danger" }).el), file];
});

// ── drawing: what is typed stays, because the parts are changed in place ──
function draw(): void {
  const s = st, q = s?.recovery;
  const [name, make]: [string, () => HTMLElement] = broken ? ["broken" + broken, brokenView] : !s ? ["wait", () => h("div", { class: "main" }, skeleton("box", { height: 88 }), skeleton("box", { height: 72, count: 3 }))]
    : !s.enabled ? ["off", offView] : q ? ["recovery" + q.ticket, () => recoveryView(q)] : s.pendingRecovery || !s.unlocked ? [s.resetTicket ? "locked, cut off" : "locked", lockedView] : !s.locked ? ["first", firstView]
      : ["main", () => { main = mainView(); main.update(); return main.el; }];
  if (name === shown) { if (name === "main") main?.update(); return; }
  const from = shown === "main" ? "left" : name === "main" ? "right" : "fade";
  shown = name;
  if (name !== "main") main = null;
  const next = make();
  void swap(view, next, { from });
  if (name !== "wait") next.querySelector<HTMLElement>(".gate input")?.focus({ preventScroll: true });
}

box.append(h("div", { class: "page" }, pageHead("Accounts", "Your own Roblox accounts, saved on this device only.", button({ label: "All settings", kind: "quiet", href: "options.html#g-Accounts" }).el),
  alert, view, h("p", { class: "muted small", id: "ax-safety", role: "note" }, "A saved login works like a password. Anyone who can use this browser while your accounts are unlocked can use them. Only save accounts that are yours, and never share an export.")));
alert.hidden = true;
draw();
void settingsReady().then(() => refresh(true), () => { broken = "ROXTRA couldn't read its settings. Reload the page."; draw(); });

// Something changed elsewhere: another tab, the window on Roblox, MCP, a lock. Several at once count as one.
const later = () => { clearTimeout(again); again = window.setTimeout(() => { if (busy) later(); else void refresh(false); }, 200); };
back(() => { if (!busy && st) void refresh(!st.current); return true; }, undefined, 1_000); // "log in on roblox.com and come back"
chrome.storage.onChanged.addListener((c, area) => {
  if (area === "session" ? "rx.accounts.key" in c : "rx.accounts" in c || "rx.accounts.restore" in c) later();
  const s = area === "local" ? (c["roxtra.settings"]?.newValue as Record<string, unknown> | undefined) : undefined;
  if (s && !!s["accounts.enabled"] !== !!st?.enabled) later();
});
