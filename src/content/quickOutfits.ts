// "Quick outfits" under Play on a game page (lazy module content/quickoutfits-ui.js, pages/game.ts, games.quickOutfits, default OFF).
// Uses the same flow as Outfit per game (shared/avatarwear.ts): the outfit and your avatar are read, a confirm lists what changes, only then
// is it worn. Nothing is requested until the button is pressed.
// Adapted from RoValra (GPL-3.0) src/content/features/games/actions/quickOutfits.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, closeAnimated } from "../shared/dom";
import { rbx, thumb } from "../shared/api";
import { viewerId } from "../shared/session";
import { confirmDialog } from "../shared/confirm";
import { errMsg, planOutfit, wearPlanned } from "../shared/avatarwear";
import { describeDiff, outfitsUrl } from "../shared/avatareditor";

const CSS = `
#rx-qo-btn{display:block;margin:8px 0 0;font:700 14px var(--rx-font);padding:8px 14px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-2);color:var(--rx-text-strong);cursor:pointer}
#rx-qo-bg{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;background:var(--rx-scrim)}
#rx-qo{box-sizing:border-box;width:min(640px,calc(100% - 24px));max-height:80vh;overflow:auto;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:13px/1.35 var(--rx-font);animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-qo .rx-qo-head{display:flex;justify-content:space-between;align-items:center;gap:8px}
#rx-qo h2{margin:0;font-size:18px;color:var(--rx-text-strong)}
#rx-qo button{font:600 13px var(--rx-font);color:inherit;background:var(--rx-surface-2);border:1px solid var(--rx-line);border-radius:var(--rx-r2);cursor:pointer;padding:5px 12px}
#rx-qo .rx-qo-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin-top:12px}
#rx-qo .rx-qo-tile{display:flex;flex-direction:column;gap:6px;padding:8px;text-align:left;min-width:0}
#rx-qo .rx-qo-tile:hover{border-color:var(--rx-emph)}
#rx-qo .rx-qo-pic{display:block;aspect-ratio:1;border-radius:var(--rx-r2);background:var(--rx-surface-3);overflow:hidden}
#rx-qo .rx-qo-pic img{width:100%;height:100%;object-fit:cover;display:block}
#rx-qo .rx-qo-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;width:100%}
#rx-qo .rx-qo-msg{margin:10px 0 0;color:var(--rx-text-muted)}
#rx-qo .rx-qo-msg.rx-ok{color:var(--rx-pos)}#rx-qo .rx-qo-msg.rx-bad{color:var(--rx-neg)}
#rx-qo .rx-qo-more{display:block;margin:12px auto 0}
`;
type OutfitPage = { data?: { id: number; name: string }[]; paginationToken?: string | null };

function openDialog(uid: number) {
  document.getElementById("rx-qo-bg")?.remove();
  const msg = h("div", { class: "rx-qo-msg", role: "status" }, "Loading your outfits…");
  const grid = h("div", { class: "rx-qo-grid" });
  const more = h("button", { type: "button", class: "rx-qo-more", hidden: true }, "Load more");
  const x = h("button", { type: "button", "aria-label": "Close" }, "Close");
  const box = h("div", { id: "rx-qo", role: "dialog", "aria-modal": "true", "aria-label": "Quick outfits" },
    h("div", { class: "rx-qo-head" }, h("h2", null, "Quick outfits"), x), msg, grid, more);
  const bg = h("div", { id: "rx-qo-bg" }, box);
  const close = () => { document.removeEventListener("keydown", onKey); closeAnimated(bg, { remove: true, backdrop: true }); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("#rx-confirm-bg:not(.rx-closing)")) close(); };
  x.addEventListener("click", close);
  bg.addEventListener("mousedown", (e) => { if (e.target === bg) close(); });
  document.addEventListener("keydown", onKey);
  document.body.append(bg);
  x.focus();
  const say = (t: string, cls = "") => { msg.className = `rx-qo-msg ${cls}`; msg.textContent = t; };

  let busy = false;
  const wear = async (id: number, name: string) => {
    if (busy) return;
    busy = true;
    try {
      say(`Checking "${name}"…`);
      const plan = await planOutfit(id); // reads only
      if (plan.diff.noop) return say(`You are already wearing "${name}".`, "rx-ok");
      say("");
      if (!(await confirmDialog({ title: `Wear "${plan.name}"?`, body: [h("ul", null, describeDiff(plan.diff).map((l) => h("li", null, l)))], confirm: "Wear it" }))) return;
      say("Changing your avatar…");
      const r = await wearPlanned(plan);
      say(r.ok ? `Now wearing "${plan.name}".` : r.report.filter((x) => !x.ok).map((x) => x.text).join(" "), r.ok ? "rx-ok" : "rx-bad");
    } catch (e) { say(errMsg(e), "rx-bad"); }
    finally { busy = false; }
  };

  let token = "";
  const load = async () => {
    more.disabled = true;
    try {
      const r = await rbx<OutfitPage>(outfitsUrl(uid, token || null), { private: true, ttl: 60_000, retry429: false });
      const rows = r.data ?? [];
      for (const o of rows) {
        const pic = h("span", { class: "rx-qo-pic" });
        grid.append(h("button", { type: "button", class: "rx-qo-tile", "data-id": o.id, onclick: (e: Event) => { if (e.isTrusted) void wear(o.id, o.name); } },
          pic, h("span", { class: "rx-qo-name", title: o.name }, o.name)));
        void thumb("users/outfits", o.id).then((src) => { if (src) pic.append(h("img", { src, alt: "" })); });
      }
      token = r.paginationToken ?? "";
      more.hidden = !token;
      say(grid.childElementCount ? "Pick an outfit. You confirm before anything changes." : "You have no saved outfits.");
    } catch (e) { say(errMsg(e), "rx-bad"); }
    finally { more.disabled = false; }
  };
  more.addEventListener("click", () => void load());
  void load();
}

async function main() {
  const s = await loadSettings();
  if (!s["games.quickOutfits"]) return;
  const uid = await viewerId();
  if (!uid) return;
  const play = await waitFor<HTMLElement>("#game-details-play-button-container", 20000);
  if (!play || document.getElementById("rx-qo-btn")) return;
  injectStyle("roxtra-quickoutfits", CSS);
  play.after(h("button", { type: "button", id: "rx-qo-btn", onclick: () => openDialog(uid) }, "Quick outfits"));
}
void main();
