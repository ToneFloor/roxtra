// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Feature set of its avatar page quick actions (locales "Save current outfit", "Copy all IDs", "Avatar type", main-deferred/chunk-97.js / chunk-118.js). Only the behaviour; the UI is Roxtra's own and no RoGold backend, licence, telemetry or branding is used.
// Quick tools under the avatar preview on /my/avatar (setting avatar.quick): an always-visible compact block right after Roblox's
// "Avatar isn't loading correctly? Redraw" line in the left column, so the everyday things never need the ROXTRA tab:
//   Save as outfit (inline name field -> one POST v3/outfits/create), Update outfit (pick one of your outfits -> confirm -> one PATCH v3/outfits/{id}),
//   Copy IDs (what you wear now), Wear by ID / worn list / adjust (the Advanced panel, folded in here), R6 / R15 (one POST set-player-avatar-type),
//   Redraw, and "Open ROXTRA studio" (the full panel). Bundled into the lazy content/avatar-grid.js (avatarGrid.ts mountQuick), never in page-avatar.js.
// Reads: nothing at load; one GET v2/avatar/avatar when the pointer or focus first reaches the block (avatar type), fresh reads before each write. Writes: only on a trusted click of a
// ROXTRA button, through runSteps (assertAllowedStep whitelist + fresh account re-check).
import { h, injectStyle } from "../shared/dom";
import { rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import { errMsg, runSteps } from "../shared/avatarwear";
import {
  AVATAR_URL, assetIdsText, checkOutfitName, createOutfitStep, lookFromAvatar, outfitsUrl, overwriteOutfitStep, typeStep, type AvatarType, type Look,
} from "../shared/avatareditor";

export type SideOpts = {
  /** Builds the Advanced panel (Wear by ID, worn list, adjust); it loads itself. */
  advanced: () => HTMLElement;
  /** Roblox's own Redraw. */
  redraw: () => void;
  /** Re-read an open Advanced panel after a write made here. */
  refresh: () => void;
  /** Open the full ROXTRA Avatar Studio panel (null: avatar.tools is off, no button). */
  studio: (() => void) | null;
};

const CSS = `
#rx-side{box-sizing:border-box;width:100%;max-width:100%;margin:8px 0 0;padding:8px;border:1px solid var(--rx-line);border-radius:var(--rx-r2,8px);background:var(--rx-surface-1);color:var(--rx-text);font:12px/1.4 var(--rx-font);text-align:left;overflow:hidden}
#rx-side .rx-s-head{display:flex;align-items:center;gap:6px;margin:0 0 6px;font:700 12px var(--rx-font);color:var(--rx-text-strong)}
#rx-side .rx-s-head::before{content:"";flex:none;width:6px;height:6px;border-radius:50%;background:var(--rx-brand)}
#rx-side .rx-s-head span{flex:1}
#rx-side .rx-s-grid{display:grid;grid-template-columns:1fr 1fr;gap:4px}
#rx-side button,#rx-side select{box-sizing:border-box;min-width:0;cursor:pointer;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r1,6px);padding:5px 6px;background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 12px var(--rx-font);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rx-side button:hover{background:var(--rx-hover,var(--rx-surface-2))}
#rx-side button:focus-visible,#rx-side select:focus-visible,#rx-side input:focus-visible,#rx-side summary:focus-visible{outline:2px solid var(--rx-brand);outline-offset:1px}
#rx-side button[disabled]{opacity:.5;cursor:default}
#rx-side button.rx-s-main{border-color:var(--rx-brand);background:var(--rx-brand);color:var(--rx-on-brand,#fff)}
#rx-side .rx-s-seg{display:flex;gap:0}
#rx-side .rx-s-seg button{flex:1;border-radius:0}
#rx-side .rx-s-seg button:first-child{border-radius:var(--rx-r1,6px) 0 0 var(--rx-r1,6px)}
#rx-side .rx-s-seg button:last-child{border-radius:0 var(--rx-r1,6px) var(--rx-r1,6px) 0;border-left:0}
#rx-side .rx-s-seg button[aria-pressed=true]{background:var(--rx-surface-0);box-shadow:inset 0 -2px 0 var(--rx-brand)}
#rx-side .rx-s-form{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
#rx-side .rx-s-form input,#rx-side .rx-s-form select{flex:1 1 100%;box-sizing:border-box;min-width:0;padding:5px 6px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r1,6px);background:var(--rx-surface-0);color:var(--rx-text);font:12px var(--rx-font)}
#rx-side .rx-s-form button{flex:1 1 0}
#rx-side [role=status]:not(:empty){margin-top:6px;font-weight:600}
#rx-side .rx-s-ok{color:var(--rx-pos)}#rx-side .rx-s-err{color:var(--rx-neg)}#rx-side .rx-s-hint{color:var(--rx-text-muted);font-weight:400}
#rx-side details{margin-top:6px;border-top:1px solid var(--rx-line);padding-top:4px}
#rx-side summary{cursor:pointer;font-weight:700;color:var(--rx-text-strong);padding:2px 0}
#rx-side #rx-adv{margin:4px 0 0;padding:0;border:0;background:none}
`;

const trusted = (fn: () => void) => (e: Event) => { if (e.isTrusted) fn(); };
const readLook = async (): Promise<Look> => lookFromAvatar(await rbx<unknown>(AVATAR_URL, { fresh: true, retry429: false }));
type OutfitRow = { id: number; name: string };

let side: HTMLElement | null = null, opts: SideOpts | null = null, wired = false;
const idle = (fn: () => void) => { if ("requestIdleCallback" in window) requestIdleCallback(fn, { timeout: 2000 }); else setTimeout(fn, 200); };

/** Roblox's "Avatar isn't loading correctly? Redraw" line (live: div.redraw-avatar), else the parent of a plain "Redraw" button. */
function redrawLine(): HTMLElement | null {
  const line = document.querySelector<HTMLElement>(".redraw-avatar");
  if (line) return line;
  const b = [...document.querySelectorAll<HTMLElement>("button,a")].find((x) => x.textContent?.trim() === "Redraw" && !x.closest("#rx-side,#rx-aved-left"));
  return b?.parentElement ?? null;
}

function build(o: SideOpts): HTMLElement {
  const status = h("div", { role: "status", "aria-live": "polite", "data-rx": "side-status" });
  const say = (text: string, cls = "rx-s-hint") => status.replaceChildren(...(text ? [h("span", { class: cls }, text)] : []));
  const form = h("div", { "data-rx": "side-form" });
  let busy = false;
  /** One write at a time; reports in the status line; Redraw + Advanced refresh after a write that changed what you wear. */
  const run = async (work: () => Promise<string>, after: "wear" | "none" = "none") => {
    if (busy) return;
    busy = true; say("Working…");
    try { say(await work(), "rx-s-ok"); if (after === "wear") { o.redraw(); o.refresh(); } }
    catch (e) { say(errMsg(e), "rx-s-err"); }
    finally { busy = false; }
  };
  const fail = (r: { ok: boolean; report: { ok: boolean; text: string }[] }) => { if (!r.ok) throw new Error(r.report.find((x) => !x.ok)?.text ?? "Roblox refused the change."); };

  // ── Save as outfit: inline name, then exactly one create ──
  const saveForm = () => {
    const name = h("input", { type: "text", maxlength: "100", placeholder: "Outfit name", "aria-label": "Outfit name", "data-rx": "side-save-name" });
    const go = h("button", { type: "button", class: "rx-s-main", "data-rx": "side-save-go" }, "Save");
    const send = () => {
      const bad = checkOutfitName(name.value);
      if (bad) { say(bad, "rx-s-err"); name.focus(); return; }
      const n = name.value.trim();
      void run(async () => { const look = await readLook(); fail(await runSteps([createOutfitStep(n, look)], (id) => look.assets.find((a) => a.id === id)?.name ?? `#${id}`)); form.replaceChildren(); return `Saved "${n}" as a new outfit. Reopen Avatars to see it.`; });
    };
    go.onclick = trusted(send);
    name.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.isTrusted) { e.preventDefault(); send(); } if (e.key === "Escape") form.replaceChildren(); });
    form.replaceChildren(h("div", { class: "rx-s-form" }, name, go, h("button", { type: "button", "data-rx": "side-cancel", onclick: () => form.replaceChildren() }, "Cancel")));
    say(""); name.focus();
  };

  // ── Update outfit: pick one of your outfits, then confirm replacing it with the current look ──
  const updateForm = async () => {
    const sel = h("select", { "aria-label": "Outfit to update", "data-rx": "side-upd-pick" }, h("option", { value: "" }, "Loading your outfits…"));
    const go = h("button", { type: "button", "data-rx": "side-upd-go", disabled: true }, "Replace with current look");
    form.replaceChildren(h("div", { class: "rx-s-form" }, sel, go, h("button", { type: "button", "data-rx": "side-cancel", onclick: () => form.replaceChildren() }, "Cancel")));
    say("");
    let rows: OutfitRow[] = [];
    try {
      const uid = await viewerId();
      if (!uid) throw new Error("Log in to Roblox first.");
      let token: string | null = null;
      for (let page = 0; page < 4; page++) { // 200 outfits is Roblox's cap per account type
        type Page = { data?: { id?: unknown; name?: unknown; isEditable?: unknown }[]; paginationToken?: string | null };
        const r: Page = await rbx<Page>(outfitsUrl(uid, token), { fresh: true, retry429: false });
        for (const x of r.data ?? []) if (Number.isSafeInteger(x.id) && x.isEditable !== false) rows.push({ id: x.id as number, name: String(x.name ?? `Outfit ${x.id}`) });
        token = r.paginationToken ?? null;
        if (!token) break;
      }
    } catch (e) { say(`Could not load your outfits: ${errMsg(e)}`, "rx-s-err"); rows = []; }
    if (!sel.isConnected) return;
    sel.replaceChildren(h("option", { value: "" }, rows.length ? "Pick an outfit…" : "No outfits"), ...rows.map((r) => h("option", { value: String(r.id) }, r.name)));
    sel.onchange = () => { go.disabled = !sel.value; go.textContent = "Replace with current look"; delete go.dataset.armed; };
    go.onclick = trusted(() => {
      const row = rows.find((r) => String(r.id) === sel.value);
      if (!row) return;
      if (!go.dataset.armed) { go.dataset.armed = "1"; go.classList.add("rx-s-main"); go.textContent = `Yes, overwrite "${row.name}"`; say(`"${row.name}" will be replaced with what you wear now. Click again to confirm.`); return; }
      void run(async () => { const look = await readLook(); fail(await runSteps([overwriteOutfitStep(row.id, row.name, look)], (id) => look.assets.find((a) => a.id === id)?.name ?? `#${id}`)); form.replaceChildren(); return `Updated "${row.name}" with your current look.`; });
    });
  };

  // ── Copy IDs ──
  const copyIds = (btn: HTMLButtonElement) => void run(async () => {
    const look = await readLook();
    const text = assetIdsText(look);
    try { await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 1500))]); }
    catch { const ta = h("textarea", { style: { position: "fixed", opacity: "0" } }); ta.value = text; document.body.append(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); if (!ok) throw new Error("The clipboard refused. IDs: " + text); }
    btn.blur();
    return `Copied ${look.assets.length} asset ID${look.assets.length === 1 ? "" : "s"}.`;
  });

  // ── R6 / R15 ──
  const r6 = h("button", { type: "button", "data-rx": "side-r6", "aria-pressed": "false" }, "R6");
  const r15 = h("button", { type: "button", "data-rx": "side-r15", "aria-pressed": "false" }, "R15");
  const showType = (t: AvatarType | null) => { r6.setAttribute("aria-pressed", String(t === "R6")); r15.setAttribute("aria-pressed", String(t === "R15")); };
  const setType = (t: AvatarType) => void run(async () => {
    const look = await readLook();
    if (look.type === t) { showType(t); return `Already ${t}.`; }
    fail(await runSteps([typeStep(t)], (id) => `#${id}`));
    showType(t);
    return `Switched to ${t}.`;
  }, "wear");
  r6.onclick = trusted(() => setType("R6")); r15.onclick = trusted(() => setType("R15"));

  // ── Advanced (folded) ──
  const det = h("details", { "data-rx": "side-advanced" }, h("summary", null, "Wear by ID · worn items · adjust"));
  det.addEventListener("toggle", () => {
    if (det.open && !det.querySelector("#rx-adv")) det.append(o.advanced());
    if (det.open) det.querySelector<HTMLTextAreaElement>("[data-rx=adv-ids]")?.focus();
  });

  const copyBtn = h("button", { type: "button", "data-rx": "side-copy" }, "Copy IDs");
  copyBtn.onclick = trusted(() => copyIds(copyBtn));
  const head = h("div", { class: "rx-s-head" }, h("span", null, "ROXTRA quick tools"));
  const root = h("div", { id: "rx-side", "data-rx": "side" },
    head,
    h("div", { class: "rx-s-grid" },
      h("button", { type: "button", class: "rx-s-main", "data-rx": "side-save", onclick: trusted(saveForm) }, "Save as outfit"),
      h("button", { type: "button", "data-rx": "side-update", onclick: trusted(() => void updateForm()) }, "Update outfit"),
      copyBtn,
      h("button", { type: "button", "data-rx": "side-wear", onclick: trusted(() => { det.open = true; }) }, "Wear by ID"),
      h("div", { class: "rx-s-seg", role: "group", "aria-label": "Avatar type" }, r6, r15),
      h("button", { type: "button", "data-rx": "side-redraw", onclick: trusted(() => o.redraw()) }, "Redraw avatar"),
      o.studio ? h("button", { type: "button", "data-rx": "side-studio", style: { gridColumn: "1 / -1" }, onclick: trusted(() => o.studio!()) }, "Open ROXTRA studio") : null),
    form, status, det);
  // the current avatar type is read only once the pointer or focus reaches the block (nothing is requested at page load)
  const peek = () => { root.removeEventListener("pointerenter", peek); root.removeEventListener("focusin", peek); void readLook().then((l) => showType(l.type), () => 0); };
  root.addEventListener("pointerenter", peek); root.addEventListener("focusin", peek);
  return root;
}

function place(n: number): void {
  if (!opts || side?.isConnected) return;
  const line = redrawLine();
  if (!line) { if (n > 0) setTimeout(idle, 500, () => place(n - 1)); return; }
  side ??= build(opts);
  line.after(side);
}

/** Mount once; Roblox may redraw its left column, so a click re-checks a few times (no observer). */
export function mountSide(o: SideOpts): void {
  opts = o;
  injectStyle("rx-side-css", CSS);
  place(40);
  if (!wired) { wired = true; document.addEventListener("click", () => setTimeout(place, 300, 2), { capture: true, passive: true }); }
}
