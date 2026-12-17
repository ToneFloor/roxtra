// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js 127046-127160 (per-game outfit lookup: placeId -> default / R6 / R15 slot, game-start-info avatar type) and 172629-172789 (the assigned outfit is worn before the game launches).
// DELIBERATELY DIFFERENT FROM RoGold: it wears silently on Play. Roxtra never does. When you press Play on a game you gave an outfit,
// the click is held, your avatar and that outfit are READ, and a card asks "Wear <outfit> for this game?" with what would change.
// Only "Wear it and play" sends the (whitelisted) wear requests; "Play without changing" and Cancel send nothing. Default OFF (Avatar > Outfit per game).
import { loadSettings, watchSettings } from "../shared/settingsCore";
import { h, injectStyle, closeAnimated } from "../shared/dom";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { planOutfit, wearPlanned, errMsg, type OutfitPlan } from "../shared/avatarwear";
import { gameOutfitsKey, readGameOutfits } from "../shared/avatarstore";
import { describeDiff, gameStartInfoUrl, normalizeGameOutfits, parseGameStartType, placeIdFromPath, resolveGameOutfit, type GameAvatarType, type GameEntry } from "../shared/avatareditor";

const CSS = `
#rx-opg{box-sizing:border-box;max-height:78vh;overflow:auto;overflow-wrap:anywhere;position:fixed;left:0;right:0;top:18vh;margin:0 auto;z-index:10000;width:min(460px,calc(100vw - 32px));padding:14px 16px;border-radius:var(--rx-r3);background:var(--rx-surface-0);color:var(--rx-text);border:1px solid var(--rx-line-strong);box-shadow:var(--rx-shadow-2);font:13px/1.45 var(--rx-font);animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-opg h3{margin:0 0 6px;font-size:16px;color:var(--rx-text-strong)}
#rx-opg ul{margin:6px 0;padding-left:18px}
#rx-opg .rx-hint{font-size:12px;color:var(--rx-text-muted);margin:4px 0}
#rx-opg .rx-err{color:var(--rx-neg);font-weight:600;margin:4px 0}
#rx-opg .rx-ok{color:var(--rx-pos);font-weight:600;margin:4px 0}
#rx-opg .rx-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
#rx-opg button{cursor:pointer;border:1px solid var(--rx-line);border-radius:var(--rx-r2);padding:6px 12px;font:700 13px var(--rx-font);background:var(--rx-surface-3);color:inherit}
#rx-opg button.rx-go{background:var(--rx-primary);color:var(--rx-on-primary);border-color:transparent}
#rx-opg button[disabled]{opacity:.5;cursor:default}
`;

const placeId = placeIdFromPath(location.pathname);
let entry: GameEntry | undefined;
let bypass = false;
let card: HTMLElement | null = null;

const universeId = () => Number(document.querySelector<HTMLElement>("#game-detail-meta-data")?.dataset.universeId) || 0;
async function gameAvatarType(): Promise<GameAvatarType | null> {
  const u = universeId();
  if (!u || !(entry?.R6 || entry?.R15)) return null; // the avatar type only matters when an R6 / R15 slot exists
  try { return parseGameStartType(await rbx<unknown>(gameStartInfoUrl(u), { ttl: 600_000, retry429: false })); } catch { return null; }
}

function close() { closeAnimated(card, { remove: true }); card = null; document.removeEventListener("keydown", onKey, true); }
function onKey(e: KeyboardEvent) { if (e.key === "Escape") close(); }
function show(...kids: (Node | null)[]) {
  if (!card) {
    injectStyle("roxtra-outfitpergame", CSS);
    card = h("div", { id: "rx-opg", role: "dialog", "aria-label": "Outfit for this game", "data-rx": "opg" });
    document.body.append(card);
    document.addEventListener("keydown", onKey, true);
  }
  card.replaceChildren(...(kids.filter(Boolean) as Node[]));
  card.querySelector<HTMLButtonElement>("[data-rx=opg-cancel]")?.focus();
  return card;
}
const btn = (label: string, rx: string, on: (e: Event) => void, cls = "") => h("button", { type: "button", class: cls, "data-rx": rx, onclick: on }, label) as HTMLButtonElement;

/** Let the held Play click through (once). */
function play(target: HTMLElement) { close(); bypass = true; try { target.click(); } finally { bypass = false; } }

async function ask(target: HTMLElement) {
  const prompt = show(h("h3", null, "Outfit for this game"), h("div", { class: "rx-hint", "data-rx": "opg-status" }, "Checking your outfit…"), btn("Cancel", "opg-cancel", close));
  const current = () => card === prompt && target.isConnected && placeIdFromPath(location.pathname) === placeId;
  let plan: OutfitPlan;
  try {
    const id = resolveGameOutfit(entry, await gameAvatarType());
    if (!current()) return;
    if (!id) { play(target); return; }
    plan = await planOutfit(id); // reads only
  } catch (e) {
    if (!current()) return;
    show(h("h3", null, "Could not check your outfit"), h("div", { class: "rx-err" }, errMsg(e)), h("div", { class: "rx-row" }, btn("Play anyway", "opg-skip", () => play(target), "rx-go"), btn("Cancel", "opg-cancel", close)));
    return;
  }
  if (!current()) return;
  if (plan.diff.noop) { play(target); return; } // already wearing it: nothing to ask
  const wear = btn("Wear it and play", "opg-wear", async e => {
    if (!e.isTrusted || !current()) return;
    wear.setAttribute("disabled", ""); skip.setAttribute("disabled", "");
    status.textContent = "Changing your avatar…";
    const r = await wearPlanned(plan);
    if (r.ok) { status.className = "rx-ok"; status.textContent = "Done. Starting the game…"; setTimeout(() => { if (current()) play(target); }, 300); return; }
    status.className = "rx-err"; status.replaceChildren(...r.report.filter((x) => !x.ok).map((x) => h("div", null, x.text)));
    skip.removeAttribute("disabled"); skip.textContent = "Play anyway";
  }, "rx-go");
  const skip = btn("Play without changing", "opg-skip", () => play(target));
  const status = h("div", { class: "rx-hint", "data-rx": "opg-status", role: "status" }, "Nothing changes unless you press Wear it and play.");
  show(h("h3", null, `Wear "${plan.name}" for this game?`),
    h("div", { class: "rx-hint" }, "You gave this game an outfit. Wearing it changes your Roblox avatar:"),
    h("ul", { "data-rx": "opg-lines" }, describeDiff(plan.diff).map((l) => h("li", null, l))),
    status, h("div", { class: "rx-row" }, wear, skip, btn("Cancel", "opg-cancel", close)));
}

loadSettings().then(async (s) => {
  if (!placeId || !s["avatar.tools"] || !s["avatar.outfitPerGame"]) return;
  if (!(await viewerId())) return;
  entry = (await readGameOutfits())[String(placeId)];
  const myKey = await gameOutfitsKey(); // this account's map only: another account's change never reaches this tab
  chrome.storage.onChanged.addListener((c, area) => { if (area === "local" && myKey && c[myKey]) entry = normalizeGameOutfits(c[myKey].newValue)[String(placeId)]; });
  let enabled = true;
  watchSettings((s) => {
    enabled = !!s["avatar.tools"] && !!s["avatar.outfitPerGame"];
    if (!enabled) close();
  });
  // capture phase: runs before the page's own Play handler, and only when this game has an assigned outfit
  document.addEventListener("click", (ev) => {
    if (bypass || !enabled || !entry) return;
    const t = (ev.target as Element | null)?.closest?.("#game-details-play-button-container button") as HTMLElement | null;
    if (!t || t.closest("[id^='rx-'],[class*='rx-']")) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    if (!card) void ask(t);
  }, true);
});
