// The content of the Switch Accounts window on www.roblox.com: our own page in a frame, so nothing about accounts passes through Roblox's page.
// The worker lets it do only what the window needs. What it shows is decided in window/model.ts; here it is drawn.
import { hides } from "../../../core";
import { settingsReady } from "../../../core/settings/store";
import { button, h, icon, mask, mount, real } from "../../../ui";
import { avatar, badge, enterAll, progress, reorder, skeleton, swap } from "../../../ui/flow.shared";
import { textField } from "../../../ui/forms.shared";
import { iCheck, iPlus, iWarn } from "../../../ui/icons";
import { ownPage } from "../../../ui/own-page";
import { confirm } from "../../../ui/window.shared";
import { maskOwnPage } from "../../look/public";
import { ask, openAccounts } from "../link";
import { type Action, type Row, switcher, type View } from "../window/model";
import { frameToken, WWW } from "../window/token";

ownPage(new URLSearchParams(location.search).get("t") === "light" ? "light" : "dark");
const main = document.getElementById("root")!, host = h("div", { style: "height:100%" });
main.append(host);
const root = mount(host, { css: `
.rx{height:100%}.rx>.k-pane{height:100%}
.v{display:flex;flex-direction:column;height:100%}
.scroll{flex:1;min-height:0;padding:0 16px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
.foot{display:flex;flex-wrap:wrap;gap:var(--rx-s2);padding:var(--rx-s3) var(--rx-s5) var(--rx-s4)}.foot>*{flex:1;min-width:max-content}
.foot.col{flex-direction:column}.foot.col>*{flex:none;min-width:0}
.note{display:flex;align-items:center;gap:var(--rx-s2);margin:0 var(--rx-s5) var(--rx-s2);color:var(--rx-text)}.note.bad,.say.bad .k-ic{color:var(--rx-neg)}.note>span{flex:1}
li{position:relative;display:flex;align-items:center;gap:var(--rx-s2);border-radius:var(--rx-r2)}
.row{display:flex;flex:1;align-items:center;gap:var(--rx-s3);min-width:0;min-height:64px;padding:var(--rx-s2);border:0;border-radius:var(--rx-r2);background:none;color:inherit;text-align:start;cursor:pointer}
.row[aria-current]{cursor:default;--tint:transparent;--tint-press:transparent}
.who{flex:1;min-width:0}.who>*{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.who>b{font-size:16px;line-height:22px}.who>.muted{white-space:normal;overflow-wrap:anywhere}
.tick{color:var(--rx-text-strong)}
li .k-btn{margin-right:var(--rx-s2)}li>.k-bar{position:absolute;inset:auto 8px 2px;height:2px}
ul{transition:opacity var(--rx-dur-2) var(--rx-ease)}.v[data-busy] li:not([data-at]){opacity:.5}
.wait{display:flex;align-items:center;gap:var(--rx-s3);min-height:64px;padding:var(--rx-s2)}.wait>:last-child{width:45%}
.say{display:grid;align-content:center;justify-items:center;gap:var(--rx-s3);flex:1;padding:var(--rx-s4) var(--rx-s5);text-align:center;font-size:16px;line-height:24px}
.lock{flex:1;display:grid;align-content:center;padding:0 var(--rx-s5)}` });
const box = root.box, wait = () => h("li", { class: "wait", "aria-hidden": "true" }, skeleton("circle", { width: 48 }), skeleton("text"));
box.append(h("div", { class: "v" }, h("div", { class: "scroll" }, h("ul", { "aria-label": "Saved accounts", "aria-busy": "true" }, wait(), wait(), wait())))); // until the worker answers

const close = () => parent.postMessage({ rxAcct: 1, close: true }, WWW);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !e.defaultPrevented) close(); }); // a question on top takes the first Escape for itself
document.addEventListener("keydown", (e) => { if (e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault(); }, true); // the key that opened the window may still be down

// The page around this frame can fade it or lay something over it, and only the browser can tell (Firefox can't: there it counts as seen).
// A press that signs somebody in or out counts as it is only while all of the window is plainly visible. Otherwise the kit's confirm asks first.
let clear = false;
const look = new IntersectionObserver((all) => { clear = (all.at(-1) as { isVisible?: boolean } | undefined)?.isVisible ?? true; }, { trackVisibility: true, delay: 100 } as IntersectionObserverInit);
look.observe(main);
// How big the frame is drawn, only our script outside can see. It says so in every frame; "too small" or silence counts as not seen.
let last = 0, since = Infinity, slow = 0;
/** As in the kit's confirm: a computer that is always slow gets 0.25 s between two frames, or a yes would be asked for again and again. */
const gap = () => slow > 8 ? 250 : 120;
addEventListener("message", (e) => {
  const d = e.data as { rxAcct?: unknown; token?: unknown; full?: unknown } | null;
  if (!token || e.source !== parent || e.origin !== WWW || d?.rxAcct !== 1 || d.token !== token) return;
  const now = performance.now();
  if (d.full !== true) since = Infinity; else if (since === Infinity) since = now; else if (now - last > gap()) { slow++; since = now; }
  last = now;
});
const steady = () => performance.now() - last < gap() && performance.now() - since > 500;
/** Right after the press nothing is known yet, so look again a moment later. */
const plain = async () => { if (!clear || !steady()) return false; await new Promise((r) => setTimeout(r, 150)); return clear && steady(); };
/** The kit's confirm waits that moment by itself. A yes at the wrong size is asked again. */
const sure: typeof confirm = async (o) => { while (await confirm(o)) if (steady()) return true; return false; };
const pressed = async (what: string, run: () => unknown) => { if (await plain() || await sure({ title: `${what}?`, body: "ROXTRA couldn't be sure yet that this window was fully visible, so it asks once more.", confirm: what })) void run(); };

// ── drawing. The same kind of view is changed in place; another one slides in ──
type Drawn = { kind: View["kind"]; el: HTMLElement; update(v: View): void; first?: HTMLElement };
let drawn: Drawn | null = null, working: (() => void) | null = null;
const buttons = new Map<Action, ReturnType<typeof button>>(), lines = new Map<Row, HTMLElement>();

function press(a: Action, more: { wide?: boolean; size?: "s"; quiet?: boolean } = {}): HTMLElement {
  const b = button({ label: a.label, kind: a.main ? "primary" : more.quiet ? "quiet" : "normal", wide: more.wide, size: more.size, icon: a.id === "add" ? iPlus : null, onPress: () => void (a.signs ? pressed(a.label, a.run) : a.run()) });
  if (a.id) b.el.id = a.id;
  buttons.set(a, b);
  return b.el;
}
const foot = (actions: Action[], col = false) => h("div", { class: `foot${col ? " col" : ""}` }, actions.map((a, i) => press(a, { quiet: i > 0 && !a.main })));

function list(): Drawn {
  const ul = h("ul", { "aria-label": "Saved accounts" }), notes = h("div", { "aria-live": "polite" }), end = h("div"), el = h("div", { class: "v" }, notes, h("div", { class: "scroll" }, ul), end);
  type Line = { li: HTMLElement; hit: HTMLButtonElement; side: HTMLElement; row: Row; face: string };
  const have = new Map<number, Line>(), check = wait();
  function line(row: Row): Line {
    const hit = h("button", { type: "button", class: "row tint", "data-user": row.who.userId }), side = h("span"), li = h("li", null, hit, side), l: Line = { li, hit, side, row, face: "" };
    side.style.display = "contents";
    hit.addEventListener("click", (e) => { const run = l.row.press; if (run && real(e)) void pressed(hides("ownName") ? "Switch to this account" : `Switch to @${l.row.who.name}`, run); });
    return l;
  }
  function fill(l: Line, row: Row, save: Action | null): void {
    const { who } = row, name = who.displayName || who.name, face = JSON.stringify([name, who.name, row.avatar, row.label, row.color, !row.press]);
    l.row = row; lines.set(row, l.li);
    if (l.face !== face) {
      l.face = face;
      l.hit.replaceChildren(mask(avatar({ name, src: row.avatar || null, size: 48 }), "ownName"), mask(h("span", { class: "who" }, h("b", null, name), h("span", { class: "muted" }, "@" + who.name)), "ownName"), ...(row.label ? [mask(badge(row.label, { color: row.color }), "ownName")] : []), ...(row.press ? [] : [h("span", { class: "tick", role: "img", "aria-label": "Logged in now" }, icon(iCheck, 24))]));
    }
    if (row.press) { l.hit.removeAttribute("aria-current"); l.hit.setAttribute("aria-label", `Switch to ${name}, @${who.name}`); }
    else { l.hit.setAttribute("aria-current", "true"); l.hit.removeAttribute("aria-label"); }
    l.side.replaceChildren(...(save ? [press(save, { size: "s" })] : []));
  }
  function update(v: View): void {
    if (v.kind !== "list") return;
    lines.clear();
    const all = [...(v.now ? [v.now] : []), ...v.rows], keep = new Set(all.map((r) => r.who.userId));
    const change = () => {
      for (const [id, l] of have) if (!keep.has(id)) { l.li.remove(); have.delete(id); }
      const kids = all.map((r) => { const l = have.get(r.who.userId) ?? line(r); have.set(r.who.userId, l); fill(l, r, r === v.now ? v.save : null); return l.li; });
      if (v.checking) kids.unshift(check); else check.remove();
      kids.forEach((k, i) => { if (ul.children[i] !== k) ul.insertBefore(k, ul.children[i] ?? null); });
    };
    if (el.isConnected) void reorder(ul, change); else change();
    notes.replaceChildren(...(v.error ? [h("p", { class: "note bad", role: "alert" }, icon(iWarn, 20), h("span", null, v.error))] : []), ...(v.warn ? [h("p", { class: "note", role: "alert" }, icon(iWarn, 20), h("span", null, v.warn.text), press(v.warn.again, { size: "s" }))] : []),
      ...(all.length || v.checking ? [] : [h("p", { class: "note" }, "No accounts saved yet.")]));
    const at = root.box.querySelector<HTMLElement>(".foot :focus")?.id;
    end.replaceChildren(foot(v.actions));
    if (at) end.querySelector<HTMLElement>("#" + at)?.focus();
  }
  return { kind: "list", el, update };
}
function lock(): Drawn {
  let send: (pass: string) => Promise<void> = async () => {}, sent = "";
  const go = () => void send(sent = pass.input.value), pass = textField({ label: "Passphrase", type: "password", onSubmit: go, onInput: () => pass.set({ error: null }) });
  pass.input.setAttribute("data-ax", "pass");
  const ok: Action = { label: "Unlock", main: true, run: async () => go() }, end = h("div");
  const el = h("div", { class: "v" }, h("div", { class: "lock" }, pass.el), end);
  return { kind: "lock", el, first: pass.input, update(v) {
    if (v.kind !== "lock") return;
    const error = pass.input.value === sent ? v.error : ""; // typed on since: nobody has checked that yet
    send = v.unlock; pass.set({ error: error || null });
    end.replaceChildren(foot([ok, ...v.actions], true));
    if (error) (pass.input as HTMLInputElement).select();
  } };
}
/** The text with its account names masked. */
function masked(text: string, names: string[] = []): (string | HTMLElement)[] {
  const out: (string | HTMLElement)[] = [];
  for (const n of names) { const i = text.indexOf(n); if (i < 0) continue; out.push(text.slice(0, i), mask(h("span", null, n), "ownName")); text = text.slice(i + n.length); }
  return [...out, text];
}
function say(): Drawn {
  const el = h("div", { class: "v" });
  return { kind: "say", el, update(v) {
    if (v.kind !== "say") return;
    const main = v.actions.findIndex((a) => a.main), actions = main > 0 ? [v.actions[main]!, ...v.actions.filter((_, i) => i !== main)] : v.actions;
    el.replaceChildren(h("div", { class: `say${v.bad ? " bad" : ""}`, role: v.bad ? "alert" : null }, v.bad ? icon(iWarn, 28) : null, h("p", null, masked(v.text, v.names))), foot(actions, true));
  } };
}
/** Never a button: a held Enter must not switch accounts. */
const home = () => (drawn?.first ?? main).focus({ preventScroll: true });
addEventListener("focus", () => { if (document.activeElement === document.body) home(); }); // the browser can hand us the focus late

function show(v: View): void {
  buttons.clear();
  if (drawn?.kind === v.kind && v.kind !== "say") return drawn.update(v);
  const from = !drawn ? "fade" : v.kind === "list" ? "left" : "right", next = v.kind === "list" ? list() : v.kind === "lock" ? lock() : say();
  next.update(v); drawn = next;
  void swap(box, next.el, { from });
  if (v.kind === "list") void enterAll(next.el.querySelectorAll<HTMLElement>("li"));
  home();
}
function busy(on: boolean, at: Action | Row | null): void {
  working?.(); working = null;
  const el = drawn?.el;
  if (!on || !el) return;
  const li = at && "who" in at ? lines.get(at) : undefined, b = at && !("who" in at) ? buttons.get(at) : at === null && drawn?.kind === "lock" ? [...buttons].find(([a]) => a.label === "Unlock")?.[1] : undefined;
  const line = li ? progress({ label: "Switching", value: null }).el : null, rest = [...buttons.values()].filter((x) => x !== b && x.el.id !== "manage"); // "Back" would look like a way to stop it
  if (line) { li!.append(line); li!.setAttribute("data-at", ""); }
  el.setAttribute("data-busy", ""); b?.set({ busy: true }); for (const x of rest) x.set({ disabled: true });
  working = () => { el.removeAttribute("data-busy"); li?.removeAttribute("data-at"); line?.remove(); b?.set({ busy: false }); for (const x of rest) x.set({ disabled: false }); };
}

// ── the secret, then the list ──
const ready = settingsReady().then(maskOwnPage); // no name is drawn before we know whether to mask it
let token = "";
const ui = switcher({
  ask: async (op, input) => {
    // the very first question can come before the worker knows this frame: the browser lists it a moment later
    for (let i = 0; ; i++) try { return await ask(op, { ...input, token }); } catch (e) {
      if ((e as { code?: string }).code !== "sender" || i > 2 || drawn) throw e;
      await new Promise((r) => setTimeout(r, 60 * (i + 1)));
    }
  },
  manage() { void openAccounts(); close(); }, sure, show, busy,
});
const strange = () => show({ kind: "say", bad: true, text: "Close this window and open it again from the gear menu.", actions: [] });
const start = (t: string) => { if (token) return; token = t; void ready.then(() => ui.start(), () => show({ kind: "say", bad: true, text: "ROXTRA couldn't read its settings. Close this window and reload the page.", actions: [] })); };
if (!frameToken({ parent, top, self: window, ancestors: location.ancestorOrigins, listen: (run) => addEventListener("message", run) }, start)) strange();
else setTimeout(() => { if (!token) strange(); }, 5000);
// The worker forgot this window: another tab opened one, or this page is gone.
chrome.storage.session?.onChanged?.addListener((c) => { for (const [k, v] of Object.entries(c)) if (token && k.startsWith("rx.accounts.window.") && !v.newValue && (v.oldValue as { token?: string } | undefined)?.token === token) close(); });
