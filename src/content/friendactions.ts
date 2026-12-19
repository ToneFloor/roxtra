// One safety net on someone's profile (/users/<id>/profile), always in the profile bundle:
//  Confirm before Unfriend (friends.confirmUnfriend): a click on Roblox's own "Unfriend" is held back until you confirm in a small dialog.
// The two off-by-default account actions (Cancel a friend request you sent: friends.cancelRequest; Trusted friend: friends.trusted) live in
// content/friendextras-ui.js (content/friendExtras.ts), imported only while one of them is on, so the profile bundle carries none of their code.
// Roblox's profile markup was not seen with these buttons on screen (UNVERIFIED), so the code looks at what a button SAYS ("Unfriend")
// instead of at class names. Nothing is requested until you click, and nothing here changes the account without the dialog.
import { loadSettings } from "../shared/settingsCore";
import { confirmDialog } from "../shared/confirm";
import { profileId } from "../shared/reveal";
import { freshViewerId, viewerId } from "../shared/session";
import { isUnfriendLabel, normalizeLabel } from "../shared/friendactions";
import { shownName } from "../shared/profileName";

const target = (): number | null => profileId(location.pathname);
const labelOf = (el: Element): string => normalizeLabel(el.textContent);

async function main() {
  const s = await loadSettings();
  const uid = target();
  if (!uid) return;
  const me = await viewerId();
  if (!me || me === uid) return; // logged out, or your own profile: no friend buttons there
  if (s["friends.confirmUnfriend"] !== false) holdUnfriend(uid, me);
  if (s["friends.cancelRequest"] || s["friends.trusted"]) import(chrome.runtime.getURL("content/friendextras-ui.js")).catch(String);
}

// ── 1. confirm before Unfriend ───────────────────────────────────────────────
function holdUnfriend(uid: number, me: number) {
  document.addEventListener("click", (e) => {
    if (!e.isTrusted) return;
    const el = (e.target as Element | null)?.closest<HTMLElement>("button, a, li, [role='menuitem'], [role='button']");
    if (!el || el.closest(".rx-cancelreq,.rx-trust,#rx-confirm-bg") || !isUnfriendLabel(labelOf(el))) return;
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

void main();
