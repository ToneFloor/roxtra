// "Friends allowed" on a private server you just bought (lazy module content/psnew-ui.js, pages/game.ts, servers.psAutoFriends, default OFF).
// After Roblox creates the server, ROXTRA asks; only the confirm click sends the change. Servers you already had are never touched.
// Adapted from RoValra (GPL-3.0) src/content/features/games/autoFriendsAllowed.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h } from "../shared/dom";
import { rbx } from "../shared/api";
import { confirmDialog } from "../shared/confirm";
import { createdServerId } from "../shared/rovalraGames";

async function main() {
  if (!(await loadSettings())["servers.psAutoFriends"]) return;
  const done = new Set<string>();
  document.addEventListener("rx-ps-created", (e) => {
    const id = createdServerId((e as CustomEvent).detail);
    if (!id || done.has(id)) return;
    done.add(id);
    void (async () => {
      // Roblox's own "purchase complete" dialog comes first; ours sits above it
      if (!(await confirmDialog({ title: "Let friends join your new private server?", body: "Turns on \"Friends Allowed\" for the private server you just created.", confirm: "Allow friends", cancel: "Not now" }))) return;
      const note = (t: string) => { const el = h("div", { role: "status", style: { position: "fixed", top: "72px", left: "50%", translate: "-50% 0", zIndex: "100003", padding: "10px 16px", borderRadius: "var(--rx-r2)", background: "var(--rx-surface-2)", color: "var(--rx-text-strong)", boxShadow: "var(--rx-shadow-2)", font: "600 14px var(--rx-font)" }, "data-rx": "psnew-note" }, t); document.body.append(el); setTimeout(() => el.remove(), 5000); };
      try { await rbx(`https://games.roblox.com/v1/vip-servers/${id}/permissions`, { method: "PATCH", body: { friendsAllowed: true }, ttl: 0 }); note("Friends can now join your new private server."); }
      catch { note("Couldn't turn on Friends Allowed. Set it in the server's settings."); }
    })();
  });
  const s = document.createElement("script");
  s.src = chrome.runtime.getURL("content/psnew-hook.js");
  s.onload = () => s.remove();
  (document.head ?? document.documentElement).append(s);
}
void main();
