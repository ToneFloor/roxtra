// /my/account: "First account?" and "Trusted Creator Program?" rows (read only) and the Light/Dark switcher Roblox used to have
// (account.themeSwitcher, OFF, confirm before it changes anything). Lazy content/accountmisc.js, imported by pages/account.ts.
// Adapted from RoValra (GPL-3.0) src/content/features/settings/roblox/{firstAccount,legacyThemeSwitcher}.js@4c2206d
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { h, injectStyle } from "../shared/dom";
import { rbx } from "../shared/api";
import { confirmDialog } from "../shared/confirm";
import { metaViewerId } from "../shared/session";

const CSS = `.rx-ac{margin:12px 0;font:14px/1.45 var(--rx-font);color:var(--rx-text)}
.rx-ac dt{font-weight:700;color:var(--rx-text-strong)}.rx-ac dd{margin:0}.rx-ac small{display:block;color:var(--rx-text-muted)}
.rx-ac select{display:block;min-width:180px;margin-top:4px;padding:6px 8px;border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-surface-2);color:var(--rx-text-strong);font:inherit}`;
const THEMES_URL = "https://accountsettings.roblox.com/v1/themes/1/0";
let s: Settings;

async function cached<T>(name: string, uid: number, load: () => Promise<T | null>): Promise<T | null> {
  const key = `rx.acc.${name}.${uid}`;
  const c = (await chrome.storage.local.get(key))[key] as { at: number; v: T } | undefined;
  if (c && Date.now() - c.at < 3_600_000) return c.v;
  const v = await load().catch(() => null);
  if (v !== null) await chrome.storage.local.set({ [key]: { at: Date.now(), v } });
  return v;
}
const row = (cls: string, title: string, value: string, note: string) =>
  h("dl", { class: `rx-ac ${cls}` }, h("dt", null, title), h("dd", null, value), h("small", null, note));

const busy = new WeakSet<Element>();
async function info(section: Element, uid: number): Promise<void> {
  if (busy.has(section)) return;
  busy.add(section);
  if (s["account.firstAccount"] && !section.querySelector(".rx-ac-first")) {
    const v = await cached("first", uid, async () => {
      const p = (await rbx<{ playerInfo?: { isOriginalUser?: boolean; originalAccountCreationTimestampMs?: string | number } }>(
        "https://apis.roblox.com/player-hydration-service/v1/players/signed", { ttl: 600_000, private: true, retry429: false })).playerInfo;
      return typeof p?.isOriginalUser === "boolean" ? { first: p.isOriginalUser, at: Number(p.originalAccountCreationTimestampMs) || 0 } : null;
    });
    if (v) section.append(row("rx-ac-first", "First account?", v.first ? "Yes" : "No",
      "Whether Roblox counts this as the first account you made." + (v.at ? ` First account created ${new Date(v.at).toLocaleDateString()}.` : "")));
  }
  if (s["account.trustedCreator"] && !section.querySelector(".rx-ac-trust")) {
    const v = await cached("trust", uid, async () => (await rbx<{ isActionAllowed?: boolean }>(
      "https://itemconfiguration.roblox.com/v1/permissions/action-allowed-for-item-type?trustedCreatorCheck=true&action=1&assetType=61",
      { ttl: 600_000, private: true, retry429: false })).isActionAllowed === true);
    if (v !== null) section.append(row("rx-ac-trust", "Trusted Creator Program", v ? "Yes" : "No", "Roblox's own answer for this account."));
  }
  busy.delete(section);
}

async function themeSwitcher(section: Element): Promise<void> {
  if (section.querySelector(".rx-ac-theme")) return;
  const select = h("select", { "aria-label": "Roblox theme", disabled: true }, h("option", { value: "Light" }, "Light"), h("option", { value: "Dark" }, "Dark"));
  section.append(h("label", { class: "rx-ac rx-ac-theme" }, h("b", null, "Theme"), select));
  const now = await rbx<{ themeType?: string }>(THEMES_URL, { fresh: true, retry429: false }).then((r) => r.themeType, () => undefined);
  if (now !== "Light" && now !== "Dark") return; // unknown value: leave the box disabled, change nothing
  let current = now;
  select.value = now; select.disabled = false;
  select.addEventListener("change", async (e) => {
    const next = select.value, uid = metaViewerId();
    select.value = current;
    if (!e.isTrusted || !uid || next === current) return;
    if (!await confirmDialog({ title: "Change your Roblox theme?", body: `This changes the theme saved on your account to ${next}, on every device.`, confirm: `Use ${next}` })) return;
    const ok = await rbx(THEMES_URL, { method: "PATCH", body: { themeType: next }, ttl: 0, expectedViewer: uid }).then(() => true, () => false);
    if (!ok) { select.after(h("small", { role: "alert" }, "Roblox did not accept the change.")); return; }
    current = next as "Light" | "Dark"; select.value = next;
    document.body.classList.replace(next === "Dark" ? "light-theme" : "dark-theme", next.toLowerCase() + "-theme");
  });
}

function scan(): void {
  const uid = metaViewerId();
  if (!uid) return;
  const anchor = document.querySelector("#account-change-password,#fido-registration-container,.passkey-upsell-banner")?.closest(".setting-section");
  const personal = [...document.querySelectorAll("h2.setting-section-header")].find((x) => x.textContent?.trim() === "Personal")?.closest(".setting-section");
  if (!anchor && !personal) return;
  injectStyle("rx-ac-style", CSS);
  if (anchor && (s["account.firstAccount"] || s["account.trustedCreator"])) void info(anchor.querySelector(".section-content") ?? anchor, uid);
  if (personal && s["account.themeSwitcher"]) void themeSwitcher(personal.querySelector(".section-content") ?? personal);
}

let t = 0;
new MutationObserver(() => { if (!t) t = window.setTimeout(() => { t = 0; scan(); }, 300); }).observe(document.body, { childList: true, subtree: true });
void loadSettings().then((v) => { s = v; scan(); });
watchSettings((v) => {
  s = v;
  if (!v["account.firstAccount"]) document.querySelectorAll(".rx-ac-first").forEach((n) => n.remove());
  if (!v["account.trustedCreator"]) document.querySelectorAll(".rx-ac-trust").forEach((n) => n.remove());
  if (!v["account.themeSwitcher"]) document.querySelectorAll(".rx-ac-theme").forEach((n) => n.remove());
  scan();
});
