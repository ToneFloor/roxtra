// Two safety nets on someone's profile (/users/<id>/profile), both about friends:
//  1. Confirm before Unfriend (friends.confirmUnfriend): a click on Roblox's own "Unfriend" is held back until you confirm in a small dialog.
//  2. Cancel a friend request you sent (friends.cancelRequest): next to Roblox's greyed "Pending" button a "Cancel request" button appears; after a
//     confirm it withdraws the request.
// Roblox's profile markup was not seen with these buttons on screen (UNVERIFIED), so both look at what a button SAYS ("Unfriend", "Pending")
// instead of at class names. Nothing is requested until you click, and nothing here changes the account without the dialog.
import { loadSettings } from "../shared/settingsCore";
import { ApiError, cancelFriendRequest, getFriendStatus } from "../shared/api";
import { confirmDialog } from "../shared/confirm";
import { h, injectStyle, waitFor } from "../shared/dom";
import { profileId } from "../shared/reveal";
import { freshViewerId, viewerId } from "../shared/session";
import { cancelIfPending, isCancelLabel, isUnfriendLabel, normalizeLabel } from "../shared/friendactions";

const CSS = `
.rx-cancelreq{display:inline-flex;align-items:center;min-height:32px;margin:0 0 0 8px;padding:0 14px;border:0;border-radius:var(--rx-r2);background:transparent;color:var(--rx-text-strong);box-shadow:inset 0 0 0 1px var(--rx-line);font:inherit;font-size:14px;font-weight:600;cursor:pointer}
.rx-cancelreq:hover{background:var(--rx-hover)}
.rx-cancelreq[disabled]{opacity:.55;cursor:default}
`;

const target = (): number | null => profileId(location.pathname);
const shownName = (): string => {
  const el = document.querySelector<HTMLElement>(".user-profile-header h1, .profile-header-title-container h1, .user-profile-header .profile-name, h1");
  return el?.textContent?.trim().replace(/\s+/g, " ").slice(0, 60) || "this person";
};
const labelOf = (el: Element): string => normalizeLabel(el.textContent);

async function main() {
  const s = await loadSettings();
  const uid = target();
  if (!uid) return;
  const me = await viewerId();
  if (!me || me === uid) return; // logged out, or your own profile: no friend buttons there
  if (s["friends.confirmUnfriend"] !== false) holdUnfriend(uid, me);
  if (s["friends.cancelRequest"] !== false) void watchPending(uid, me);
}

// ── 1. confirm before Unfriend ───────────────────────────────────────────────
function holdUnfriend(uid: number, me: number) {
  document.addEventListener("click", (e) => {
    if (!e.isTrusted) return;
    const el = (e.target as Element | null)?.closest<HTMLElement>("button, a, li, [role='menuitem'], [role='button']");
    if (!el || el.closest(".rx-cancelreq, #rx-confirm-bg") || !isUnfriendLabel(labelOf(el))) return;
    e.preventDefault(); e.stopImmediatePropagation();
    void confirmDialog({
      title: `Unfriend ${shownName()}?`, danger: true, confirm: "Unfriend",
      body: "You will no longer be friends. To be friends again, you would have to send a new friend request.",
    }).then(async (ok) => {
      if (!ok || await freshViewerId() !== me || target() !== uid || !el.isConnected || !isUnfriendLabel(labelOf(el))) return;
      el.click(); // untrusted replay bypasses this handler
    });
  }, true);
}

// ── 2. cancel a request you sent ─────────────────────────────────────────────
async function watchPending(uid: number, me: number) {
  injectStyle("rx-friendactions", CSS);
  const header = await waitFor<HTMLElement>(".user-profile-header, .profile-header-overlay", 20000);
  if (!header) return;
  let busy = false;
  const sync = () => {
    if (busy) return;
    const pending = [...header.querySelectorAll<HTMLElement>("button, a, [role='button']")].find((b) => !b.closest(".rx-cancelreq") && isCancelLabel(labelOf(b)));
    const mine = header.querySelector<HTMLElement>(".rx-cancelreq");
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
  new MutationObserver(() => sync()).observe(header, { childList: true, subtree: true, characterData: true });
  sync();
}

void main();
