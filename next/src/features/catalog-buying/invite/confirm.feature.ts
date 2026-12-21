// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js
// (handlePrivateServerInvite: confirm before a private server link launches).
import type { Feature, Start } from "../../../core";
import { button } from "../../../ui";
import { openDialog } from "../../../ui/window.shared";
import { join } from "../../servers/public.shared";
import { open } from "../door.shared";
import { inviteFor } from "./link";

export const feature: Feature = { on: "games.psConfirm", pages: ["game"], when: { near: "[data-rx-want=invite]" } };
export const start: Start = (ctx) => {
  ctx.undo(open("invite", (full: string) => {
    const it = inviteFor(full, location);
    if (!it) return;
    const title = document.querySelector(".game-title-container h1")?.textContent?.trim() || document.title.replace(/ - Roblox$/, "");
    let used = false;
    const no = button({ label: "Cancel", onPress: () => d.close() });
    const yes = button({ label: "Join", kind: "primary", onPress: (e) => {
      if (used) return;
      used = true; d.close();
      void join({ kind: "private", placeId: it.placeId, linkCode: it.code }, { press: e, notice: { kind: "server", title, names: [] },
        // no login ticket: open the link once more with a one-time pass, so Roblox's own page starts it
        fallback: () => { sessionStorage.setItem("rx.psAllow", it.code); location.replace(it.href); } });
    } });
    no.el.setAttribute("data-rx-first", "");
    const d = openDialog({ title: "Join this private server?", size: "s", closed: true, body: `You opened a private server invite link${title ? ` for ${title}` : ""}. Roblox starts only if you choose Join.`, actions: [no.el, yes.el] });
    ctx.undo(() => d.close());
  }));
};
