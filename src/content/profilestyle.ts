// ROXTRA profile style on /users/<id>/profile: shows the banner + accent another ROXTRA user put in their public About text
// as a short code (format and checks: shared/profilestyle.ts), hides that code line from the About text for ROXTRA users,
// and on your own profile offers a "Style my profile" editor that only COPIES the code (nothing is written to the account).
// Safety: the image URL never comes from the description. Only an asset id does; the URL comes from Roblox's thumbnails API
// and is shown only if it is https on *.rbxcdn.com, in an <img> with no referrer. GET requests only, all to roblox.com.
// Cost: the description comes from users/v1/users/<id> (same cached URL the details card uses, so usually no extra call);
// one thumbnails GET only when the profile actually carries a banner code. Nothing runs on other pages.
import { loadSettings } from "../shared/settingsCore";
import { closeAnimated, h, injectStyle, waitFor } from "../shared/dom";
import { getUser, rbx } from "../shared/api";
import { viewerId } from "../shared/session";
import {
  FRAMES, assetIdFrom, formatStyle, isHex6, parseStyle, pickThumb, stripStyle, thumbUrl,
  type Frame, type ProfileStyle,
} from "../shared/profilestyle";

const CSS = `
#rx-pstyle{position:relative;box-sizing:border-box;width:100%;height:clamp(88px,15vw,168px);margin:0 0 12px;border-radius:var(--rx-r3);overflow:hidden;
 background:var(--rx-surface-1);border:1px solid var(--rx-line);contain:strict}
#rx-pstyle.rx-ps-bare{height:6px;border:0!important;margin:0 0 10px;border-radius:var(--rx-pill);background:var(--rx-ps-accent,transparent)}
#rx-pstyle img{display:block;width:100%;height:100%;object-fit:cover;object-position:center;opacity:0;transition:opacity var(--rx-dur-3) var(--rx-ease)}
#rx-pstyle img.rx-ps-in{opacity:1}
#rx-pstyle.rx-ps-line::after{content:"";position:absolute;left:0;right:0;bottom:0;height:4px;background:var(--rx-ps-accent,transparent)}
#rx-pstyle.rx-ps-bare::after{display:none}
#rx-pstyle.rx-ps-ring{border:2px solid var(--rx-ps-accent,var(--rx-line))}
#rx-pstyle .rx-ps-edit{position:absolute;top:8px;right:8px}
#rx-pstyle-own{display:flex;justify-content:flex-end;margin:0 0 8px}
.rx-ps-btn{cursor:pointer;border:1px solid var(--rx-line-strong);background:var(--rx-surface-0);color:var(--rx-text-strong);border-radius:var(--rx-pill);
 padding:5px 12px;font:600 13px var(--rx-font);box-shadow:var(--rx-shadow-1);white-space:nowrap}
.rx-ps-btn:hover{border-color:var(--rx-emph)}
.rx-ps-btn.rx-ps-primary{background:var(--rx-primary);color:var(--rx-on-primary);border-color:transparent}
.rx-ps-btn[disabled]{opacity:.5;cursor:default}
#rx-ps-modal{position:fixed;inset:0;z-index:10050;background:var(--rx-scrim);display:flex;align-items:center;justify-content:center;padding:16px;animation:rx-fade-in var(--rx-dur-2) var(--rx-ease)}
#rx-ps-modal .rx-ps-dlg{box-sizing:border-box;width:min(520px,100%);max-height:calc(100vh - 32px);overflow:auto;background:var(--rx-surface-0);color:var(--rx-text);
 border-radius:var(--rx-r3);box-shadow:var(--rx-shadow-2);padding:var(--rx-s4) var(--rx-s5) var(--rx-s5);font:14px/1.45 var(--rx-font);animation:rx-pop-in var(--rx-dur-2) var(--rx-ease) both}
#rx-ps-modal h2{margin:0;font-size:18px;font-weight:700;color:var(--rx-text-strong)}
#rx-ps-modal .rx-ps-hd{display:flex;align-items:center;gap:8px;margin-bottom:var(--rx-s3)}
#rx-ps-modal .rx-ps-x{margin-left:auto;cursor:pointer;border:0;background:none;color:inherit;font-size:20px;line-height:1;padding:2px 6px;border-radius:var(--rx-r1)}
#rx-ps-modal .rx-ps-x:hover{background:var(--rx-hover)}
#rx-ps-modal label.rx-ps-l{display:block;font-weight:600;color:var(--rx-text-strong);margin:var(--rx-s3) 0 var(--rx-s1)}
#rx-ps-modal input[type=text],#rx-ps-modal select{box-sizing:border-box;width:100%;padding:7px 10px;border-radius:var(--rx-r2);border:1px solid var(--rx-line-strong);background:var(--rx-surface-1);color:inherit;font:inherit}
#rx-ps-modal .rx-ps-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
#rx-ps-modal .rx-ps-sw{width:24px;height:24px;border-radius:50%;border:2px solid var(--rx-surface-0);box-shadow:0 0 0 1px var(--rx-line-strong);cursor:pointer;padding:0}
#rx-ps-modal .rx-ps-sw[aria-pressed=true]{box-shadow:0 0 0 2px var(--rx-text-strong)}
#rx-ps-modal .rx-ps-none{width:auto;height:24px;border-radius:var(--rx-pill);padding:0 10px;background:var(--rx-surface-1);color:inherit;font:600 12px var(--rx-font)}
#rx-ps-modal input[type=color]{width:34px;height:26px;padding:0;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r1);background:none;cursor:pointer}
#rx-ps-modal .rx-ps-hint{font-size:12px;color:var(--rx-text-muted);margin-top:var(--rx-s1)}
#rx-ps-modal .rx-ps-msg{font-size:12px;margin-top:var(--rx-s1);color:var(--rx-text-muted)}
#rx-ps-modal .rx-ps-msg.rx-ps-bad{color:var(--rx-neg)}
#rx-ps-modal .rx-ps-prev{margin-top:var(--rx-s2)}
#rx-ps-modal .rx-ps-prev #rx-pstyle-pv{position:relative;box-sizing:border-box;width:100%;height:120px;border-radius:var(--rx-r3);overflow:hidden;background:var(--rx-surface-1);border:1px solid var(--rx-line)}
#rx-ps-modal #rx-pstyle-pv img{display:block;width:100%;height:100%;object-fit:cover}
#rx-ps-modal #rx-pstyle-pv.rx-ps-line::after{content:"";position:absolute;left:0;right:0;bottom:0;height:4px;background:var(--rx-ps-accent,transparent)}
#rx-ps-modal #rx-pstyle-pv.rx-ps-ring{border:2px solid var(--rx-ps-accent,var(--rx-line))}
#rx-ps-modal .rx-ps-code{display:flex;gap:6px;margin-top:var(--rx-s1)}
#rx-ps-modal .rx-ps-code input{font-family:ui-monospace,Consolas,monospace}
#rx-ps-modal ol{margin:var(--rx-s2) 0 0;padding-left:20px;font-size:13px}
`;

/** Accent presets: brand red, warm tones, green, teal, neutrals. No blue/purple (owner rule); any colour can still be picked. */
const SWATCHES = ["c8161d", "e0592a", "e5a823", "17703a", "0f766e", "d63a7a", "202227", "9aa0a6"];
const FRAME_LABEL: Record<Frame, string> = { line: "Underline", ring: "Outline", none: "None" };

const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Asset id -> Roblox CDN URL, or null. Pending renders are retried twice (fresh, so the cached "Pending" is not reused). */
async function resolveBanner(id: number): Promise<string | null> {
  for (let i = 0; i < 3; i++) {
    const r = await rbx<unknown>(thumbUrl(id), { ttl: 3_600_000, retry429: false, fresh: i > 0 }).catch(() => null);
    const got = pickThumb(r, id);
    if (got !== "pending") return got;
    await sleep(1200);
  }
  return null;
}

/** Fill a banner box (live banner or editor preview). Every value is re-checked here: colour = 6 hex digits, URL = rbxcdn (pickThumb). */
function paint(box: HTMLElement, s: ProfileStyle, url: string | null): void {
  box.classList.remove("rx-ps-line", "rx-ps-ring");
  if (s.color && isHex6(s.color)) box.style.setProperty("--rx-ps-accent", `#${s.color}`); else box.style.removeProperty("--rx-ps-accent");
  if (s.color && s.frame !== "none") box.classList.add(s.frame === "ring" ? "rx-ps-ring" : "rx-ps-line");
  box.querySelector("img")?.remove();
  if (!url) return;
  const img = h("img", { alt: "", referrerpolicy: "no-referrer", decoding: "async", loading: "lazy", draggable: "false" });
  img.addEventListener("load", () => img.classList.add("rx-ps-in"), { once: true });
  img.addEventListener("error", () => img.remove(), { once: true });
  img.src = url; // safeCdnUrl-checked (https, *.rbxcdn.com) by pickThumb
  box.prepend(img);
}

// ── hide the code from the About text (ROXTRA users only) ─────────────────────────────────────────
const SKIP = new Set(["TEXTAREA", "INPUT", "SCRIPT", "STYLE"]);
function hideCodeIn(root: Node): void {
  // a TreeWalker never yields its own root: an added/changed text node is checked directly
  const nodes: Text[] = [];
  if (root.nodeType === Node.TEXT_NODE) nodes.push(root as Text);
  else { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) nodes.push(t as Text); }
  for (const n of nodes) {
    if (!/\[rx1/i.test(n.data)) continue;
    const p = n.parentElement;
    if (!p || SKIP.has(p.tagName) || p.isContentEditable || p.closest("#rx-ps-modal,#rx-pstyle")) continue;
    const next = stripStyle(n.data);
    if (next !== n.data) n.data = next;
  }
}
function watchAbout(root: HTMLElement): void {
  hideCodeIn(root);
  // About renders late and "Read more" re-renders it: a scoped observer for 30 s, plus a re-check after clicks inside the profile
  const obs = new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "characterData") hideCodeIn(m.target);
      else for (const a of m.addedNodes) hideCodeIn(a);
    }
  });
  obs.observe(root, { childList: true, subtree: true, characterData: true });
  setTimeout(() => obs.disconnect(), 30_000);
  root.addEventListener("click", () => setTimeout(() => hideCodeIn(root), 60), { capture: true, passive: true });
}

// ── owner editor ─────────────────────────────────────────────────────────────────────────────────
async function copyText(text: string): Promise<boolean> {
  try {
    await Promise.race([navigator.clipboard.writeText(text), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 1500))]);
    return true;
  } catch {
    const ta = h("textarea", { style: { position: "fixed", opacity: "0" } });
    ta.value = text; document.body.append(ta); ta.select();
    const ok = document.execCommand("copy"); ta.remove();
    return ok;
  }
}

function openEditor(current: ProfileStyle | null): void {
  if (document.getElementById("rx-ps-modal")) return;
  const prevFocus = document.activeElement as HTMLElement | null;
  let color: string | null = current ? current.color : "c8161d";
  let banner: number | null = current?.banner ?? null;
  let bannerUrl: string | null = null;
  let bannerOk = banner == null;
  let seq = 0, timer = 0;

  const idIn = h("input", { type: "text", id: "rx-ps-id", placeholder: "Decal or image ID, or its link", autocomplete: "off", spellcheck: "false" });
  idIn.value = banner ? String(banner) : "";
  const idMsg = h("div", { class: "rx-ps-msg", "aria-live": "polite" });
  const picker = h("input", { type: "color", "aria-label": "Custom accent colour" });
  picker.value = `#${color ?? "c8161d"}`;
  const sws = SWATCHES.map((c) => h("button", { type: "button", class: "rx-ps-sw", title: `#${c}`, "aria-label": `Accent #${c}`, style: { background: `#${c}` } }));
  const none = h("button", { type: "button", class: "rx-ps-sw rx-ps-none" }, "No accent");
  const frameSel = h("select", { id: "rx-ps-frame" }, FRAMES.map((f) => h("option", { value: f }, FRAME_LABEL[f])));
  frameSel.value = current?.frame ?? "line";
  const pv = h("div", { id: "rx-pstyle-pv" });
  const codeOut = h("input", { type: "text", id: "rx-ps-out", readonly: true, "aria-label": "Your style code" });
  const copyBtn = h("button", { type: "button", class: "rx-ps-btn rx-ps-primary", id: "rx-ps-copy" }, "Copy code");
  const copyMsg = h("div", { class: "rx-ps-msg", "aria-live": "polite" });

  const style = (): ProfileStyle => ({ banner: bannerOk ? banner : null, color, frame: frameSel.value as Frame });
  const refresh = () => {
    sws.forEach((b, i) => b.setAttribute("aria-pressed", String(SWATCHES[i] === color)));
    none.setAttribute("aria-pressed", String(color == null));
    const s = style();
    paint(pv, s, bannerOk ? bannerUrl : null);
    const code = formatStyle(s);
    codeOut.value = code;
    copyBtn.disabled = !code || !bannerOk;
  };
  const checkBanner = () => {
    const raw = idIn.value.trim();
    const my = ++seq;
    if (!raw) { banner = null; bannerUrl = null; bannerOk = true; idMsg.textContent = ""; idMsg.className = "rx-ps-msg"; refresh(); return; }
    const id = assetIdFrom(raw);
    if (id == null) { bannerOk = false; idMsg.textContent = "That is not a Roblox image or decal ID or link."; idMsg.className = "rx-ps-msg rx-ps-bad"; refresh(); return; }
    banner = id; bannerOk = false; idMsg.textContent = "Checking the image on Roblox…"; idMsg.className = "rx-ps-msg"; refresh();
    void resolveBanner(id).then((url) => {
      if (my !== seq) return;
      bannerUrl = url; bannerOk = !!url;
      idMsg.textContent = url ? "Image found." : "Roblox has no approved image for that ID yet (still in review, removed, or not an image).";
      idMsg.className = url ? "rx-ps-msg" : "rx-ps-msg rx-ps-bad";
      refresh();
    });
  };

  idIn.addEventListener("input", () => { clearTimeout(timer); timer = window.setTimeout(checkBanner, 450); });
  sws.forEach((b, i) => b.addEventListener("click", () => { color = SWATCHES[i]; picker.value = `#${color}`; refresh(); }));
  none.addEventListener("click", () => { color = null; refresh(); });
  picker.addEventListener("input", () => { const v = picker.value.replace(/^#/, "").toLowerCase(); if (isHex6(v)) { color = v; refresh(); } });
  frameSel.addEventListener("change", refresh);
  copyBtn.addEventListener("click", async () => {
    if (copyBtn.disabled) return;
    const ok = await copyText(codeOut.value);
    copyMsg.textContent = ok ? "Copied. Now paste it into your About (steps below)." : "Copy failed: select the code and copy it by hand.";
    copyMsg.className = ok ? "rx-ps-msg" : "rx-ps-msg rx-ps-bad";
  });

  const close = () => { document.removeEventListener("keydown", onKey, true); closeAnimated(modal, { remove: true, backdrop: true }); prevFocus?.focus?.(); };
  const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  const dlg = h("div", { class: "rx-ps-dlg", role: "dialog", "aria-modal": "true", "aria-labelledby": "rx-ps-title" },
    h("div", { class: "rx-ps-hd" }, h("h2", { id: "rx-ps-title" }, "Style my profile"),
      h("button", { type: "button", class: "rx-ps-x", "aria-label": "Close", onclick: close }, "×")),
    h("div", { class: "rx-ps-hint" }, "Other ROXTRA users see a banner and accent on your profile. Everyone else just sees a short code in your About."),
    h("label", { class: "rx-ps-l", for: "rx-ps-id" }, "Banner image"), idIn,
    h("div", { class: "rx-ps-hint" }, "Upload a decal or image on Roblox (it is reviewed by Roblox first), then paste its ID or link. Wide images work best (16:9). Leave empty for no banner."),
    idMsg,
    h("label", { class: "rx-ps-l" }, "Accent colour"), h("div", { class: "rx-ps-row" }, ...sws, picker, none),
    h("label", { class: "rx-ps-l", for: "rx-ps-frame" }, "Accent style"), frameSel,
    h("label", { class: "rx-ps-l" }, "Preview"), h("div", { class: "rx-ps-prev" }, pv),
    h("label", { class: "rx-ps-l", for: "rx-ps-out" }, "Your code"), h("div", { class: "rx-ps-code" }, codeOut, copyBtn), copyMsg,
    h("ol", null,
      h("li", null, "Copy the code."),
      h("li", null, "On your profile, edit your About and paste the code on its own line at the end, then save."),
      h("li", null, "To remove your style, delete that line. ROXTRA never changes your profile for you.")));
  const modal = h("div", { id: "rx-ps-modal" }, dlg);
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  document.addEventListener("keydown", onKey, true);
  injectStyle("roxtra-profilestyle", CSS);
  document.body.append(modal);
  refresh();
  if (banner != null) checkBanner();
  idIn.focus();
}

// ── mount ────────────────────────────────────────────────────────────────────────────────────────
/** Insert `el` before `anchor` and put it back if a React re-render drops it (scoped, 15 s). Returns a stop function (call before removing it on purpose). */
function keepAfterRemount(el: HTMLElement, anchor: HTMLElement): () => void {
  anchor.insertAdjacentElement("beforebegin", el);
  const host = anchor.parentElement;
  if (!host) return () => {};
  const obs = new MutationObserver(() => { if (!el.isConnected && anchor.isConnected) anchor.insertAdjacentElement("beforebegin", el); });
  obs.observe(host, { childList: true });
  const t = setTimeout(() => obs.disconnect(), 15_000);
  return () => { clearTimeout(t); obs.disconnect(); };
}

async function main() {
  if (!uid) return;
  const s = await loadSettings();
  const showStyles = s["profile.styles"] !== false, editor = s["profile.styleEditor"] !== false;
  if (!showStyles && !editor) return;
  // start the description request now, in parallel with Roblox rendering the header, so the banner box usually lands before the header paints
  const descP = getUser(uid).then((u) => (u as { description?: unknown }).description).catch(() => null);
  const own = editor ? viewerId().then((v) => v === uid) : Promise.resolve(false);
  const style = parseStyle(await descP);
  const mine = await own;
  if (!mine && (!showStyles || !style)) return; // the common case: nothing to do, nothing injected
  const urlP = showStyles && style?.banner ? resolveBanner(style.banner) : Promise.resolve(null);

  const anchor = await waitFor<HTMLElement>(".profile-header-overlay", 10_000) ?? await waitFor<HTMLElement>(".user-profile-header", 2_000);
  if (!anchor) return;
  injectStyle("roxtra-profilestyle", CSS);
  const editBtn = mine ? h("button", { type: "button", class: "rx-ps-btn rx-ps-edit", onclick: () => openEditor(style) }, style ? "Edit style" : "Style my profile") : null;

  if (showStyles && style) {
    // reserve the final height right away (the image fades in inside it): no layout shift when the picture arrives
    const box = h("div", { id: "rx-pstyle", "aria-hidden": "true" });
    if (!style.banner) box.classList.add("rx-ps-bare");
    paint(box, style, null);
    if (editBtn && style.banner) { box.removeAttribute("aria-hidden"); box.append(editBtn); }
    const stopKeep = keepAfterRemount(box, anchor);
    if (editBtn && !style.banner) keepAfterRemount(h("div", { id: "rx-pstyle-own" }, editBtn), box);
    void urlP.then((url) => { if (url) paint(box, style, url); else if (style.banner && !style.color && !editBtn) { stopKeep(); box.remove(); } });
    const about = anchor.closest<HTMLElement>(".profile-platform-container") ?? document.querySelector<HTMLElement>(".profile-content") ?? anchor.parentElement;
    if (about) watchAbout(about);
  } else if (editBtn) {
    keepAfterRemount(h("div", { id: "rx-pstyle-own" }, editBtn), anchor);
  }
}

void main();
