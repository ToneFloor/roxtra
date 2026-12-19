// Accounts page: the local account switcher UI. Everything here is a button the user presses; all cookie work happens in the
// worker (src/background/accounts.ts), which only accepts messages from this page. The page never receives a saved cookie
// (except the export file the user asked for) and never shows one: a saved session is just "saved".
// Saved only on this computer. Nothing is synced or sent anywhere.
import { h, injectStyle } from "../shared/dom";
import { icon, emptyArt } from "../shared/icons";
import { saveSettings } from "../shared/settingsCore";
import { MIN_PASSPHRASE, SAFETY_NOTE, type Info, type PublicAccount } from "../shared/accounts";
import { moderationLink } from "./moderationLink";

type Cur = { userId: number; name: string; displayName: string } | null;
type Recovery = { ticket: string; canRestore: boolean; signedIn: boolean };
type St = { recovery?: Recovery; pendingRecovery?: boolean; resetTicket?: string; enabled: boolean; accounts: PublicAccount[]; locked: boolean; unlocked: boolean; signedIn: boolean | null; current: Cur; max: number };

const root = document.getElementById("root")!;
const fileEl = document.getElementById("ax-file") as HTMLInputElement;

let st: St = { enabled: false, accounts: [], locked: false, unlocked: true, signedIn: false, current: null, max: 12 };
let note: { text: string; kind: "ok" | "err"; moderated?: boolean } | null = null;
let busy = false;
let loaded = false;
// state that must survive a redraw
type Preview = { ticket: string; info: Info; already: boolean; full: boolean };
const adv = { open: false, text: "", preview: null as Preview | null };

injectStyle("rx-ax-style", `
@media(max-width:560px){body>header{flex-wrap:wrap}body>header>.logo+div{flex:1 1 60%}}
.ax-warn{background:var(--risk-bg);color:var(--risk-fg);border:1px solid var(--risk-line);border-radius:12px;padding:12px 16px;margin-top:16px;line-height:1.45}
.ax-warn b{display:block;margin-bottom:2px}
.ax-sec{background:var(--card);border:1px solid var(--line);border-radius:14px;margin-top:16px;padding:16px 18px}
.ax-sec>h2{margin:0 0 12px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut)}
.ax-msg{margin-top:16px;padding:10px 14px;border-radius:10px;border:1px solid var(--line);background:var(--card)}
.ax-msg.err{border-color:var(--danger);color:var(--danger)}
.ax-login{display:inline-block;color:var(--fg);font-weight:600;line-height:2;margin-inline-start:6px}
.ax-msg.ok{border-color:var(--acc)}
.ax-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;padding:10px 0;border-top:1px solid var(--line)}
.ax-row:first-of-type{border-top:0}
.ax-dot{width:6px;align-self:stretch;border-radius:4px;flex:none}
.ax-av{width:44px;height:44px;border-radius:50%;background:var(--field);border:1px solid var(--line);flex:none;object-fit:cover}
.ax-who{flex:1 1 200px;min-width:0}
.ax-who b{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ax-who span{color:var(--mut);font-size:12.5px}
.ax-badge{display:inline-block;font-size:11.5px;font-weight:600;border:1px solid var(--line);border-radius:99px;padding:0 8px;margin-left:6px;color:var(--mut);vertical-align:middle}
.ax-badge.now{border-color:var(--acc);color:var(--acc)}
.ax-tools{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.ax-tools input[type=text],.ax-sec input[type=password],.ax-sec input[type=text]{background:var(--field);color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:6px 9px;font:inherit}
.ax-tools input[type=text]{width:150px}
.ax-tools button{padding:6px 10px}
.ax-form{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px}
.ax-note{color:var(--mut);font-size:12.5px;margin-top:8px;line-height:1.45}
.ax-empty{color:var(--mut);padding:6px 0;text-align:center}
.ax-sec details{margin-top:14px;border:1px solid var(--line);border-radius:10px;padding:10px 14px}
.ax-sec details>summary{cursor:pointer;font-weight:600}
.ax-sec details[open]>summary{margin-bottom:8px}
.ax-cookie{-webkit-text-security:disc;text-security:disc;min-height:84px}
.ax-prev{display:flex;gap:12px;align-items:center;margin-top:12px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--field);flex-wrap:wrap}
.ax-root[aria-busy=true] button{opacity:.55;pointer-events:none}
dialog.ax-dlg{background:var(--card);color:var(--fg);border:1px solid var(--line);border-radius:14px;padding:20px 22px;max-width:520px;width:calc(100% - 40px)}
dialog.ax-dlg::backdrop{background:rgba(0,0,0,.5)}
dialog.ax-dlg h3{margin:0 0 10px;font-size:17px}
dialog.ax-dlg p{margin:8px 0;line-height:1.45}
dialog.ax-dlg .ax-btns{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:16px}
dialog.ax-dlg input[type=text]{width:100%;background:var(--field);color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:8px 10px;font:inherit;margin-top:6px}
`);

// ── talking to the worker ────────────────────────────────────────────────────
async function call<T = Record<string, unknown>>(op: string, extra: Record<string, unknown> = {}): Promise<T & { ok: true }> {
  let r: { ok?: boolean; error?: string; code?: string } | undefined;
  try { r = await chrome.runtime.sendMessage({ type: "rx-acct", op, ...extra }); } catch { r = undefined; }
  if (!r) throw new Error("The extension did not answer. Reload the extension and try again.");
  if (!r.ok) throw Object.assign(new Error(r.error ?? "That did not work."), { code: r.code });
  return r as T & { ok: true };
}
async function refresh(check = true) {
  const prevSigned = st.signedIn;
  const r = await call<St>("state", { check });
  st = { ...r, current: check ? r.current : st.current };
  if (!r.unlocked || !r.enabled) { adv.preview = null; adv.text = ""; }
  if (!check) st.signedIn = prevSigned;
  loaded = true;
}
/** Runs one action with the page marked busy; shows its message or its error, then redraws. */
async function act(fn: () => Promise<string | void>, opts: { check?: boolean; refresh?: boolean } = {}) {
  if (busy) return;
  busy = true; root.setAttribute("aria-busy", "true");
  try { const m = await fn(); note = m ? { text: m, kind: "ok" } : null; }
  catch (e) { note = { text: (e as Error).message, kind: "err", moderated: e instanceof Error && "code" in e && e.code === "moderated" }; }
  if (opts.refresh !== false) {
    try { await refresh(opts.check !== false); } catch (e) { note = { text: (e as Error).message, kind: "err" }; }
  }
  busy = false; root.removeAttribute("aria-busy");
  draw();
}

// ── confirm dialog (native <dialog>, so keyboard and screen readers work) ────
type Btn = { label: string; value: string; kind?: "pri" | "danger" };
function ask(o: { title: string; body: (string | Node)[]; word?: string; buttons: Btn[] }): Promise<string | null> {
  return new Promise((resolve) => {
    const dlg = h("dialog", { class: "ax-dlg", "aria-label": o.title });
    let result: string | null = null;
    const input = o.word ? h("input", { type: "text", id: "ax-word", autocomplete: "off", spellcheck: "false", "aria-label": `Type ${o.word} to confirm` }) : null;
    const buttons = o.buttons.map((b) => h("button", { type: "button", class: b.kind ?? "", "data-v": b.value, onclick: () => { result = b.value; dlg.close(); } }, b.label));
    const sync = () => { const ok = !o.word || input!.value.trim().toUpperCase() === o.word; for (const b of buttons) b.disabled = !ok; };
    input?.addEventListener("input", sync);
    dlg.append(h("h3", null, o.title), ...o.body.map((b) => (typeof b === "string" ? h("p", null, b) : b)),
      ...(o.word && input ? [h("p", null, `Type ${o.word} to continue:`), input] : []),
      h("div", { class: "ax-btns" }, h("button", { type: "button", id: "ax-cancel", onclick: () => dlg.close() }, "Cancel"), ...buttons));
    dlg.addEventListener("close", () => { dlg.remove(); resolve(result); });
    document.body.append(dlg); sync(); dlg.showModal(); (input ?? (dlg.querySelector("#ax-cancel") as HTMLElement)).focus();
  });
}

// ── pieces ───────────────────────────────────────────────────────────────────
const who = (a: { displayName: string; name: string }) => `${a.displayName || a.name} (@${a.name})`;
const warn = () => h("div", { class: "ax-warn", role: "note", id: "ax-safety" }, h("b", null, "Read this first"), SAFETY_NOTE);

function recoverySec(backup: Recovery) {
  async function resolve(action: "restore" | "discard") {
    const restore = action === "restore";
    const answer = await ask({
      title: restore ? "Restore the previous login?" : "Discard the login backup?",
      body: [restore
        ? "This replaces the login in every Roblox tab. If the current login is unsaved, you may lose access to it. The previous login may have expired."
        : "This permanently deletes the backup and leaves the browser as it is. You may need to sign in again to use the previous account."],
      buttons: [{ label: restore ? "Restore previous login" : "Discard backup", kind: "danger", value: "yes" }],
    });
    if (answer !== "yes") return;
    await act(async () => {
      await call("resolveRecovery", { ticket: backup.ticket, action });
      return restore ? "Previous session restored. Reload your Roblox tabs." : "Backup discarded. Your browser login is unchanged.";
    });
  }
  return h("section", { class: "ax-warn", role: "alert", id: "ax-recovery" },
    h("b", null, "An account check was interrupted"),
    backup.canRestore
      ? (backup.signedIn ? "The browser login changed." : "This browser is signed out.") + " Roxtra kept the previous login. You can decide later by closing this page."
      : "No previous login can be restored. A temporary login may still be active. Discarding the backup leaves the browser as it is.",
    h("div", { class: "ax-form" },
      backup.canRestore ? h("button", { onclick: () => void resolve("restore") }, "Restore previous login") : null,
      h("button", { onclick: () => void resolve("discard") }, "Discard backup"),
      st.locked ? h("button", { onclick: () => void act(async () => { await call("lockNow"); }) }, "Lock now") : null));
}

function turnOnSec() {
  return h("section", { class: "ax-sec", id: "ax-off" }, h("h2", null, "The account switcher is off"),
    h("p", null, "It is off until you turn it on. When it is on, Roxtra can save the login sessions of Roblox accounts you own on this computer, and switch between them when you click."),
    h("div", { class: "ax-form" }, h("button", { class: "pri", id: "ax-enable", onclick: () => void act(async () => { await saveSettings({ "accounts.enabled": true }); return "Account switcher turned on."; }) }, "Turn it on")),
    h("div", { class: "ax-note" }, "You can turn it off again in Settings, under Accounts. Turning it off does not erase saved accounts; use Erase everything below for that."));
}

function currentSec() {
  const c = st.current;
  const saved = !!c && st.accounts.some((a) => a.userId === c.userId);
  let body: (Node | string)[];
  if (c) {
    body = [h("p", { id: "ax-cur" }, "Signed in to Roblox as ", h("b", null, who(c)), saved ? h("span", { class: "ax-badge now" }, "Saved") : h("span", { class: "ax-badge" }, "Not saved yet")),
      h("div", { class: "ax-form" }, h("button", { class: saved ? "" : "pri", id: "ax-save-cur", onclick: () => void saveCurrent() }, saved ? "Update the saved session" : "Save the account I'm signed in as now"),
        h("button", { id: "ax-refresh", onclick: () => void act(async () => undefined) }, "Check again")),
      h("div", { class: "ax-note" }, saved ? "Use this after you sign in again, if the saved session stops working." : "Save it before you switch, so you can always come back to it.")];
  } else if (st.signedIn) {
    body = [h("p", { id: "ax-cur" }, "Roblox is not accepting the session in this browser (signed out or expired). You can still switch to a saved account."),
      h("div", { class: "ax-form" }, h("button", { id: "ax-refresh", onclick: () => void act(async () => undefined) }, "Check again"))];
  } else {
    body = [h("p", { id: "ax-cur" }, st.signedIn === null ? "Your browser login has not been checked." : "You are not signed in to Roblox in this browser. You can switch to a saved account, or sign in on roblox.com and come back to save it."),
      h("div", { class: "ax-form" }, h("button", { id: "ax-refresh", onclick: () => void act(async () => undefined) }, "Check again"))];
  }
  return h("section", { class: "ax-sec", id: "ax-current" }, h("h2", null, "This browser right now"), ...body);
}

async function saveCurrent() {
  await act(async () => { const r = await call<{ action: string; account: PublicAccount }>("saveCurrent", { from: st.current?.userId }); return `${r.action === "added" ? "Saved" : "Updated"} ${who(r.account)}.`; });
}

function lockedSec() {
  const pass = h("input", { type: "password", id: "ax-unlock-pass", autocomplete: "off", "aria-label": "Passphrase" });
  const go = () => void act(async () => { await call("unlock", { pass: pass.value }); return "Unlocked until you close the browser."; });
  pass.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  return h("section", { class: "ax-sec", id: "ax-locked" }, h("h2", null, "Locked"),
    h("p", null, st.pendingRecovery ? "Unlock to finish an interrupted account check." : "Your saved accounts are encrypted. Enter your passphrase to switch, save or export. It stays unlocked until you close the browser."),
    h("div", { class: "ax-form" }, pass, h("button", { class: "pri", id: "ax-unlock", onclick: go }, "Unlock")),
    st.resetTicket ? h("div", { class: "ax-form" }, "Forgot your passphrase?",
      h("button", { id: "ax-reset-recovery", onclick: () => void doWipe(st.resetTicket) }, "Erase saved accounts and start over")) : null);
}

function listSec() {
  const locked = st.locked && !st.unlocked;
  const rows = st.accounts.map((a, i) => {
    const isNow = st.current?.userId === a.userId;
    const label = h("input", { type: "text", value: a.label, placeholder: "Label", maxlength: "24", "aria-label": `Label for ${who(a)}`, class: "ax-label",
      onchange: (e: Event) => void act(async () => { await call("patch", { id: a.id, label: (e.target as HTMLInputElement).value }); }, { check: false }) });
    const color = h("input", { type: "color", value: a.color, "aria-label": `Colour for ${who(a)}`, class: "ax-color",
      onchange: (e: Event) => void act(async () => { await call("patch", { id: a.id, color: (e.target as HTMLInputElement).value }); }, { check: false }) });
    return h("div", { class: "ax-row", "data-id": a.id, "data-user": a.userId },
      h("span", { class: "ax-dot", style: { background: a.color } }),
      h("img", { class: "ax-av", src: a.avatar || null, alt: "", referrerpolicy: "no-referrer", width: 44, height: 44 }),
      h("div", { class: "ax-who" }, h("b", null, a.label || a.displayName || a.name, isNow ? h("span", { class: "ax-badge now" }, "Signed in now") : null, a.unverified ? h("span", { class: "ax-badge", title: "Imported. It is checked with Roblox the first time you switch to it." }, "Not checked yet") : null),
        h("span", null, `${a.displayName || a.name} (@${a.name})`, " · ", locked ? "Locked" : st.locked ? "Encrypted" : "NOT encrypted")),
      h("button", { class: "pri ax-switch", disabled: isNow || undefined, title: locked ? "Unlock first" : "Make this the signed-in account", onclick: () => void doSwitch(a) }, isNow ? "Current" : "Switch"),
      h("div", { class: "ax-tools" }, label, color,
        h("button", { class: "ax-up", disabled: i === 0 || undefined, "aria-label": `Move ${who(a)} up`, title: "Move up", onclick: () => void act(async () => { await call("move", { id: a.id, dir: -1 }); }, { check: false }) }, icon("chevron-up", 14)),
        h("button", { class: "ax-down", disabled: i === st.accounts.length - 1 || undefined, "aria-label": `Move ${who(a)} down`, title: "Move down", onclick: () => void act(async () => { await call("move", { id: a.id, dir: 1 }); }, { check: false }) }, icon("chevron-down", 14)),
        h("button", { class: "danger ax-remove", onclick: () => void doRemove(a) }, "Remove")));
  });
  return h("section", { class: "ax-sec", id: "ax-list" }, h("h2", null, `Saved accounts (${st.accounts.length} of ${st.max})`),
    rows.length ? rows : h("div", { class: "ax-empty" }, emptyArt("accounts"), "None yet. Sign in to Roblox as one of your accounts, then press \"Save the account I'm signed in as now\"."),
    rows.length ? h("div", { class: "ax-note" }, "Switching sets that account's session in this browser and reloads your Roblox tabs. If you sign out of Roblox using a saved session, that session stops working and you must sign in and save it again.") : null);
}

/** `refused`: the worker found an unsaved account signed in that this page did not know about, so ask (again). */
async function doSwitch(a: PublicAccount, refused = false) {
  if (st.locked && !st.unlocked) { note = { text: "Unlock your accounts first.", kind: "err" }; draw(); document.getElementById("ax-unlock-pass")?.focus(); return; }
  const c = st.current;
  const unsaved = !!c && !st.accounts.some((x) => x.userId === c.userId);
  let saveFirst = false, force = false;
  if (unsaved || refused) {
    const v = await ask({
      title: "Save your current account first?",
      body: [c ? `You are signed in as ${who(c)} and that account is not saved here. If you switch now, you may not be able to get back to it without its password.`
        : "Roxtra could not tell which account is signed in. If you switch now, you may not be able to get back to it without its password."],
      buttons: [...(c ? [{ label: "Save it, then switch", value: "save", kind: "pri" } as const] : []), { label: "Switch without saving", value: "go" }],
    });
    if (!v) return;
    saveFirst = v === "save"; force = v === "go";
  }
  let again = false;
  await act(async () => {
    if (saveFirst) await call("saveCurrent", { from: c?.userId });
    const r = await call<{ displayName: string; name: string; reloaded: number }>("switch", { id: a.id, force, from: c?.userId ?? null }).catch((e) => { if (e.code !== "unsaved") throw e; again = true; });
    if (!r) return;
    return `Switched to ${who(r)}. ${r.reloaded ? "Your Roblox tabs were reloaded." : "Opened Roblox."}`;
  });
  if (again) await doSwitch(a, true); // act() has just refreshed who is signed in
}

async function doRemove(a: PublicAccount) {
  const v = await ask({
    title: `Remove ${who(a)}?`,
    body: ["This erases the saved session for this account from this computer. It does not sign you out of Roblox and does not change the account itself. You can save it again later."],
    buttons: [{ label: "Remove it", value: "rm", kind: "danger" }],
  });
  if (v !== "rm") return;
  await act(async () => { await call("remove", { id: a.id }); return `Removed ${who(a)}; its saved session is erased.`; });
}

function addSec() {
  const area = h("textarea", {
    id: "ax-cookie", class: "ax-cookie", rows: "3", autocomplete: "off", spellcheck: "false", placeholder: "Paste the .ROBLOSECURITY value here",
    oninput: (e: Event) => { adv.text = (e.target as HTMLTextAreaElement).value; }, "aria-label": "ROBLOSECURITY cookie value",
  });
  area.value = adv.text;
  const p = adv.preview;
  const prev = p ? h("div", { class: "ax-prev", id: "ax-preview" },
    h("img", { class: "ax-av", src: p.info.avatar || null, alt: "", referrerpolicy: "no-referrer", width: 44, height: 44 }),
    h("div", { class: "ax-who" }, h("b", null, who({ displayName: p.info.displayName, name: p.info.name })), h("span", null, p.already ? "Already saved: this will replace its saved session." : "Roblox says this cookie belongs to this account.")),
    h("button", { class: "pri", id: "ax-confirm-add", disabled: p.full || undefined, onclick: () => void confirmAdd(p) }, p.full ? "List is full" : "Save this account"),
    h("button", { id: "ax-cancel-add", onclick: () => void act(async () => { await call("cancelPending", { ticket: p.ticket }); adv.preview = null; adv.text = ""; }, { check: false }) }, "Cancel")) : null;
  return h("section", { class: "ax-sec", id: "ax-add" }, h("h2", null, "Add an account"),
    h("p", null, "To add an account you own, sign in to Roblox as it in this browser, then press \"Save the account I'm signed in as now\" (above). That is the safest way."),
    h("details", { id: "ax-adv", open: adv.open || null, ontoggle: (e: Event) => { adv.open = (e.target as HTMLDetailsElement).open; } },
      h("summary", null, "Advanced: add by cookie"),
      h("div", { class: "ax-warn", style: { marginTop: "8px" } }, h("b", null, "Be careful"),
        "A .ROBLOSECURITY cookie is a login. Whoever has it IS that account: no password or 2-step check is asked. Only ever paste the cookie of an account that belongs to you, and never one somebody sent you. Roxtra checks it with Roblox, shows whose account it is, and asks you to confirm before saving. It is never displayed again after that."),
      area,
      h("div", { class: "ax-form" }, h("button", { id: "ax-check", onclick: () => void checkCookie(area.value) }, "Check this cookie")),
      prev));
}

async function checkCookie(value: string) {
  adv.preview = null;
  await act(async () => {
    adv.preview = await call<Preview>("preview", { cookie: value });
    adv.text = "";
    return "That cookie is valid. Check the name below, then confirm.";
  });
}
async function confirmAdd({ ticket, info }: Preview) {
  const v = await ask({
    title: `Save ${who(info)}?`,
    body: ["This stores a login session for this account on this computer. Only save an account that is yours. You can remove it again at any time."],
    buttons: [{ label: "Yes, it is my account. Save it", value: "yes", kind: "pri" }],
  });
  if (v !== "yes") return;
  await act(async () => {
    adv.preview = null;
    const r = await call<{ action: string; account: PublicAccount }>("confirmAdd", { ticket });
    adv.text = ""; adv.open = false;
    return `${r.action === "added" ? "Saved" : "Updated"} ${who(r.account)}.`;
  });
}

function lockSec() {
  const mk = (id: string, label: string) => h("input", { type: "password", id, autocomplete: "new-password", "aria-label": label, placeholder: label });
  if (!st.locked) {
    const p1 = mk("ax-pass1", "New passphrase"), p2 = mk("ax-pass2", "Repeat it");
    return h("section", { class: "ax-sec", id: "ax-lock" }, h("h2", null, "Set a passphrase (required to save accounts)"),
      st.accounts.length ? h("div", { class: "ax-warn" }, h("b", null, "Your saved logins are not encrypted"), "They sit in this browser profile in plain text. Set a passphrase now and they are all encrypted; none are deleted.") : null,
      h("p", null, "Roxtra will not save a login without a passphrase. Once set, sessions are encrypted at rest (AES-256-GCM, key from your passphrase with PBKDF2). You unlock once per browser session, and switching needs it."),
      h("div", { class: "ax-form" }, p1, p2, h("button", { id: "ax-setlock", onclick: () => {
        if (p1.value !== p2.value) { note = { text: "The two passphrases are different.", kind: "err" }; draw(); return; }
        void act(async () => { await call("setLock", { pass: p1.value }); return "Passphrase set. Your saved sessions are now encrypted."; });
      } }, "Set passphrase")),
      h("div", { class: "ax-note" }, `At least ${MIN_PASSPHRASE} characters. There is no recovery: if you forget it, the only way out is to erase all saved accounts.`));
  }
  const old = mk("ax-old", "Current passphrase"), n1 = mk("ax-new1", "New passphrase");
  return h("section", { class: "ax-sec", id: "ax-lock" }, h("h2", null, "Passphrase lock"),
    h("p", null, st.unlocked ? "On. Your saved sessions are encrypted, and unlocked until you close the browser." : "On, and locked right now."),
    h("div", { class: "ax-form" },
      st.unlocked ? h("button", { id: "ax-locknow", onclick: () => void act(async () => { await call("lockNow"); return "Locked."; }) }, "Lock now") : null),
    h("div", { class: "ax-form" }, old, n1,
      h("button", { id: "ax-change", onclick: () => void act(async () => {
        await call("changeLock", { old: old.value, pass: n1.value });
        if (!adv.preview) return "Passphrase changed.";
        adv.preview = null;
        return "Passphrase changed. Paste the cookie and check it again before saving.";
      }) }, "Change passphrase")));
}

// ── backup ───────────────────────────────────────────────────────────────────
const FILE_WARN = [
  "The file contains login sessions in plain text, even if you set a passphrase. Anyone who gets it can sign in as these accounts without a password.",
  "Keep it secret. Never upload it, email it, put it in a cloud folder or send it to anyone, and delete it when you are done.",
];
async function doExport() {
  const v = await ask({ title: "Export accounts?", body: FILE_WARN, word: "EXPORT", buttons: [{ label: "Export the file", value: "go", kind: "danger" }] });
  if (v !== "go") return;
  await act(async () => {
    const r = await call<{ text: string; count: number }>("exportAll");
    const url = URL.createObjectURL(new Blob([r.text], { type: "application/json" }));
    h("a", { href: url, download: "roxtra-accounts.json" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return `Exported ${r.count} account${r.count === 1 ? "" : "s"}. The file holds login sessions in plain text: keep it secret and delete it when done.`;
  }, { check: false });
}
async function doImport() {
  const v = await ask({ title: "Import accounts?", body: [...FILE_WARN, "Only import a file you made yourself. Existing accounts stay unchanged. Roxtra checks each new account with Roblox the first time you switch to it."], word: "IMPORT", buttons: [{ label: "Choose the file", value: "go", kind: "danger" }] });
  if (v !== "go") return;
  fileEl.value = ""; fileEl.click();
}
fileEl.addEventListener("change", () => {
  const f = fileEl.files?.[0]; if (!f) return;
  void act(async () => {
    if (f.size > 2_000_000) throw new Error("That file is too big to be an accounts export.");
    const r = await call<{ added: number; duplicates: number; skipped: number }>("importAll", { text: await f.text() });
    const kept = r.duplicates ? ` Kept ${r.duplicates} existing ${r.duplicates === 1 ? "account" : "accounts"} unchanged.` : "";
    const skipped = r.skipped ? ` Skipped ${r.skipped} unusable or excess entries.` : "";
    return `Imported ${r.added} new.${kept}${skipped} Delete the file when you finish.`;
  }, { check: false });
});

function backupSec() {
  return h("section", { class: "ax-sec", id: "ax-backup" }, h("h2", null, "Backup and erase"),
    h("div", { class: "ax-form" },
      h("button", { id: "ax-export", disabled: !st.accounts.length || undefined, onclick: () => void doExport() }, "Export accounts"),
      h("button", { id: "ax-import", onclick: () => void doImport() }, "Import accounts"),
      h("button", { id: "ax-wipe", class: "danger", onclick: () => void doWipe() }, "Erase everything")),
    h("div", { class: "ax-note" }, "An export is a plain-text file of login sessions. Treat it like a password list: never share it. Erase everything removes every saved account and the passphrase from this browser."));
}
async function doWipe(ticket?: string) {
  const body = ticket
    ? ["You will permanently lose all saved accounts, the passphrase and the backup from the interrupted account check.",
      "Your current browser login may be temporary. It stays unchanged. You cannot restore the previous login from this backup afterward."]
    : ["This removes every saved account, its session and the passphrase from this browser. It does not sign you out of Roblox and does not change any account."];
  const v = await ask({ title: ticket ? "Erase accounts and recovery backup?" : "Erase all saved accounts?", body, word: "ERASE", buttons: [{ label: "Erase everything", value: "go", kind: "danger" }] });
  if (v !== "go") return;
  adv.preview = null; adv.text = "";
  if (ticket) {
    // A normal state refresh could try to restore the login after a failed or stale reset.
    await act(async () => {
      try { await call("resetRecovery", { ticket }); }
      catch { throw new Error("Could not reset accounts. Reload this page to check recovery before trying again."); }
      st = { enabled: true, accounts: [], locked: false, unlocked: true, signedIn: null, current: null, max: st.max };
      return "Saved accounts and recovery backup erased. Your browser login is unchanged.";
    }, { refresh: false });
    return;
  }
  await act(async () => { await call("wipe"); return "Everything was erased."; });
}

// ── draw ─────────────────────────────────────────────────────────────────────
function draw() {
  const active = document.activeElement as HTMLElement | null;
  const keep = active?.id && root.contains(active) ? active.id : "";
  root.classList.add("ax-root");
  const parts: (Node | null)[] = [warn(), note ? h("div", { class: "ax-msg " + note.kind, role: note.kind === "err" ? "alert" : "status", id: "ax-msg" }, note.text,
    note.moderated ? moderationLink("ax-login") : null) : null];
  if (!loaded) parts.push(h("div", { class: "ax-empty" }, "Loading..."));
  else if (!st.enabled) parts.push(turnOnSec());
  else if (st.pendingRecovery) parts.push(lockedSec());
  else if (st.recovery) parts.push(recoverySec(st.recovery));
  else {
    if (st.locked && !st.unlocked) parts.push(lockedSec());
    if (!st.locked) parts.push(lockSec()); // no passphrase yet: this comes first, saving is blocked until it is set
    parts.push(currentSec(), listSec(), addSec(), ...(st.locked ? [lockSec()] : []), backupSec());
  }
  root.replaceChildren(...parts.filter((x): x is Node => !!x));
  if (keep) document.getElementById(keep)?.focus();
}

draw();
void act(async () => undefined);
chrome.runtime.onMessage.addListener((m, sender) => {
  if (sender.id === chrome.runtime.id && m?.type === "rx-acct-recovery" && !busy) void act(async () => undefined);
});
chrome.storage.onChanged.addListener((ch, area) => { if (area === "local" && ch["roxtra.settings"] && !busy) void act(async () => undefined); });
