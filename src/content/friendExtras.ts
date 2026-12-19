// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-276.js:12968 + 13420-13475 + 13640-13690 + 15190-15260 (Trusted Friend Actions in the profile menu: states, outcome wording, remove warning)
// content/friendextras-ui.js: the off-by-default friend actions on someone's profile, imported by content/friendactions.ts only while one is on.
//  1. Cancel a friend request you sent (friends.cancelRequest): next to Roblox's greyed "Pending" button a "Cancel request" button appears; after a
//     confirm it withdraws the request.
//  2. Trusted friend (friends.trusted, RoGold's "Trusted Friend Actions"): a button after Roblox's own header buttons shows where you stand
//     (Add trusted friend / Trusted request sent / Accept + Decline / Trusted friend) from one GET; every send, accept, decline or remove waits for a
//     confirm, re-reads the live status and is sent only if that status still allows it (shared/trustedFriends.ts runAction).
// RoGold differences: RoGold puts the actions in its own profile menu and reads the state with a profile-platform POST; ROXTRA adds one button to
// Roblox's header and reads the GET status route. Decline is ROXTRA's (RoGold had the endpoint but no button). Markup UNVERIFIED (text-based, as before).
import { loadSettings } from "../shared/settingsCore";
import { ApiError, cancelFriendRequest, getFriendStatus } from "../shared/api";
import { confirmDialog } from "../shared/confirm";
import { h, injectStyle, waitFor } from "../shared/dom";
import { profileId } from "../shared/reveal";
import { freshViewerId, viewerId } from "../shared/session";
import { cancelIfPending, isCancelLabel, normalizeLabel } from "../shared/friendactions";
import { shownName } from "../shared/profileName";
import { actionsFor, afterAction, confirmText, doneText, getTrustStatus, runAction, statusLabel, type TrustAction, type TrustStatus } from "../shared/trustedFriends";

const CSS = `
.rx-cancelreq,.rx-trust button{display:inline-flex;align-items:center;gap:6px;min-height:32px;margin:0 0 0 8px;padding:0 14px;border:0;border-radius:var(--rx-r2);background:transparent;color:var(--rx-text-strong);box-shadow:inset 0 0 0 1px var(--rx-line);font:inherit;font-size:14px;font-weight:600;cursor:pointer;white-space:nowrap}
.rx-cancelreq:hover,.rx-trust button:hover{background:var(--rx-hover)}
.rx-cancelreq[disabled],.rx-trust button[disabled]{opacity:.55;cursor:default}
.rx-trust{display:inline-flex;align-items:center;flex-wrap:wrap;vertical-align:middle}
.rx-trust .rx-tr-chip{display:inline-flex;align-items:center;min-height:28px;margin:0 0 0 8px;padding:0 10px;border-radius:var(--rx-pill);background:var(--rx-pos-soft);color:var(--rx-pos);font-size:13px;font-weight:700}
.rx-trust .rx-tr-note{margin:0 0 0 8px;font-size:13px;color:var(--rx-text-muted)}
`;

const target = (): number | null => profileId(location.pathname);
const labelOf = (el: Element): string => normalizeLabel(el.textContent);
const header = () => waitFor<HTMLElement>(".user-profile-header, .profile-header-overlay", 20000);

async function main() {
  const s = await loadSettings();
  const uid = target();
  if (!uid) return;
  const me = await viewerId();
  if (!me || me === uid) return;
  injectStyle("rx-friendactions", CSS);
  if (s["friends.cancelRequest"]) void watchPending(uid, me);
  if (s["friends.trusted"]) void trusted(uid, me);
}

// ── 1. cancel a request you sent ─────────────────────────────────────────────
async function watchPending(uid: number, me: number) {
  const head = await header();
  if (!head) return;
  let busy = false;
  const sync = () => {
    if (busy) return;
    const pending = [...head.querySelectorAll<HTMLElement>("button, a, [role='button']")].find((b) => !b.closest(".rx-cancelreq,.rx-trust") && isCancelLabel(labelOf(b)));
    const mine = head.querySelector<HTMLElement>(".rx-cancelreq");
    if (!pending) { mine?.remove(); return; }
    if (mine && mine.previousElementSibling === pending) return;
    mine?.remove();
    const btn = h("button", { type: "button", class: "rx-cancelreq", title: "Withdraw the friend request you sent" }, "Cancel request");
    btn.addEventListener("click", async (e) => {
      if (!e.isTrusted || busy) return;
      e.preventDefault(); e.stopPropagation();
      const ok = await confirmDialog({
        title: `Cancel your friend request to ${shownName()}?`, danger: true, confirm: "Cancel request", cancel: "Keep it",
        body: "Their request is withdrawn. You can send a new one later.",
      });
      if (!ok) return;
      busy = true; btn.disabled = true; btn.textContent = "Cancelling…";
      try {
        // the page may be stale (they could have accepted): the live status decides, and only a still-pending request is withdrawn
        const r = await cancelIfPending(uid, () => getFriendStatus(me, uid), async () => {
          if (await freshViewerId() !== me || target() !== uid || !btn.isConnected) throw new ApiError(401, "Account or page changed");
          return cancelFriendRequest(uid, me);
        });
        if (r === "answered") { btn.textContent = "They already answered. Reload the page."; return; }
        btn.textContent = "Request cancelled. Reload to see Add friend.";
      } catch (err) {
        btn.disabled = false;
        if (err instanceof ApiError && err.status === 401) btn.textContent = "Account changed. Reload the page.";
        else btn.textContent = err instanceof ApiError && err.status === 429 ? "Too many tries. Wait a minute." : "Could not cancel. Try again.";
      } finally { busy = false; }
    });
    pending.after(btn);
  };
  new MutationObserver(() => sync()).observe(head, { childList: true, subtree: true, characterData: true });
  sync();
}

// ── 2. trusted friend ────────────────────────────────────────────────────────
// Roblox's own header buttons (by what they say); the control goes after the last of them, else at the end of the header.
const NATIVE = /^(message|chat|friends|connected|connections|unfriend|join|join game|join experience|pending|add friend|add connection)$/;

async function trusted(uid: number, me: number) {
  const head = await header();
  if (!head) return;
  let st: TrustStatus | null;
  try { st = await getTrustStatus(uid); } catch { return; } // 401 (logged out) or an odd answer: show nothing
  const box = h("span", { class: "rx-trust", "data-rx": "trusted" });
  let busy = false;
  let note = "";
  const render = () => {
    const acts = actionsFor(st);
    const kids: (Node | string)[] = [];
    if (st === "TrustedFriends") kids.push(h("span", { class: "rx-tr-chip", title: "You are trusted friends" }, statusLabel(st)));
    if (st === "RequestSent") kids.push(h("button", { type: "button", disabled: true, title: "Waiting for them to accept" }, statusLabel(st)));
    if (st === "RequestReceived") kids.push(h("span", { class: "rx-tr-note" }, statusLabel(st)));
    for (const a of acts) {
      const text = a === "add" ? "Add trusted friend" : a === "accept" ? "Accept trusted friend" : a === "decline" ? "Decline" : "Remove trusted";
      const b = h("button", { type: "button", "data-act": a }, text);
      b.disabled = busy;
      b.addEventListener("click", (e) => { if (e.isTrusted) void act(a, e); });
      kids.push(b);
    }
    if (note) kids.push(h("span", { class: "rx-tr-note", role: "status" }, note));
    box.replaceChildren(...kids);
    box.hidden = !kids.length;
  };
  const act = async (a: TrustAction, e: Event) => {
    e.preventDefault(); e.stopPropagation();
    if (busy) return;
    const name = shownName();
    const c = confirmText(a, name);
    if (!await confirmDialog({ title: c.title, body: c.body, confirm: c.confirm, danger: c.danger })) return;
    busy = true; note = "Working…"; render();
    try {
      if (await freshViewerId() !== me || target() !== uid) throw new ApiError(401, "Account or page changed");
      const r = await runAction(uid, a, me);
      if (r === "changed") { note = "That changed meanwhile. Nothing was sent."; st = await getTrustStatus(uid).catch(() => st); }
      else { st = afterAction(a); note = doneText(a, name); }
    } catch (err) {
      note = err instanceof ApiError && err.status === 401 ? "Account changed. Reload the page."
        : err instanceof ApiError && err.status === 429 ? "Too many tries. Wait a minute." : "Roblox refused that. Nothing changed.";
    } finally { busy = false; render(); }
  };
  render();
  const place = () => {
    const natives = [...head.querySelectorAll<HTMLElement>("button, a, [role='button']")]
      .filter((b) => !b.closest(".rx-trust,.rx-cancelreq") && NATIVE.test(labelOf(b)));
    const last = natives[natives.length - 1];
    if (last ? last.nextElementSibling === box || (last.nextElementSibling?.matches(".rx-cancelreq") && last.nextElementSibling.nextElementSibling === box) : box.parentElement === head) return;
    if (last) (last.nextElementSibling?.matches(".rx-cancelreq") ? last.nextElementSibling : last).after(box);
    else head.append(box);
  };
  place();
  // Roblox re-renders its header buttons: put the control back (childList only, header subtree only)
  new MutationObserver(() => { if (!box.isConnected || !busy) place(); }).observe(head, { childList: true, subtree: true });
}

void main();
