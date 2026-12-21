// The "Quick privacy" card (who can join me / who sees me online): STATE-CHANGING, every change asks first. Used by the Home page
// (content/home.ts, home.privacy) and the top-bar button (content/rvNav.ts, bar.privacy). Moved here from content/home.ts unchanged.
// Adapted from RoValra (GPL-3.0) content/features/navigation/privacyToggles/{joinStatus,onlineStatus}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h } from "./dom";
import { rbx } from "./api";
import { freshViewerId, viewerId } from "./session";
import { sectionHead } from "./sectionHead";
import { parsePrivacy, planPrivacy, privacyLabel, selectable, settingTitle, type PrivacyKey, type PrivacySetting } from "./home";

const SETTINGS_URL = "https://apis.roblox.com/user-settings-api/v1/user-settings";
const userId = viewerId;

export function buildPrivacy(): HTMLElement {
  let all: PrivacySetting[] = [];
  let openKey: PrivacyKey | null = null;
  const panel = h("div");
  const bar = h("div", { class: "rx-hm-bar" });
  const note = (text: string, bad = false) => h("div", { class: `rx-hm-note${bad ? " rx-bad" : ""}` }, text);
  const btns = new Map<PrivacyKey, HTMLButtonElement>();

  function labels() {
    for (const [k, b] of btns) {
      b.setAttribute("aria-expanded", String(openKey === k));
      const cur = all.find((s) => s.key === k)?.current;
      b.textContent = `${k === "whoCanJoinMeInExperiences" ? "Who can join me" : "Who sees me online"}${cur ? `: ${privacyLabel(cur)}` : ""}`;
    }
  }
  async function show(key: PrivacyKey) {
    openKey = openKey === key ? null : key;
    labels();
    if (!openKey) { panel.replaceChildren(); return; }
    const loading = note("Loading your current setting...");
    panel.replaceChildren(loading);
    const viewer = await userId();
    if (!loading.isConnected) return;
    const res = viewer && await rbx<unknown>(`${SETTINGS_URL}/settings-and-options`, { fresh: true, retry429: false }).catch(() => null);
    if (!loading.isConnected) return;
    if (!viewer || !res) { panel.replaceChildren(note("Could not read your privacy settings. Nothing was changed.", true)); return; }
    all = parsePrivacy(res);
    labels();
    const me = all.find((s) => s.key === key);
    if (!me) { panel.replaceChildren(note("Roblox did not return this setting. Nothing was changed.", true)); return; }
    const other = all.find((s) => s.key !== key);
    const opts = selectable(me, other);
    panel.replaceChildren(
      h("div", { class: "rx-hm-note" }, `${settingTitle(key)} (now: ${privacyLabel(me.current)}). Choose an option, then confirm.`),
      h("div", { class: "rx-hm-opts" }, opts.map((o) => h("button", {
        type: "button", class: `rx-hm-btn${o.value === me.current ? " rx-cur" : ""}`, disabled: o.value === me.current,
        onclick: (e: Event) => confirmChange(key, o.value, viewer, e.currentTarget as HTMLButtonElement),
      }, o.label + (o.value === me.current ? " (current)" : "")))));
  }
  function confirmChange(key: PrivacyKey, to: string, viewer: number, option: HTMLButtonElement) {
    const plan = planPrivacy(key, to, all);
    if (!plan.length) return;
    const yes = h("button", { type: "button", class: "rx-hm-btn rx-hm-danger" }, "Change my Roblox setting");
    const no = h("button", { type: "button", class: "rx-hm-btn" }, "Cancel");
    const box = h("div", { class: "rx-hm-confirm", role: "alertdialog", "aria-label": "Confirm privacy change" },
      h("div", null, "This changes your Roblox account:"),
      h("ul", null, plan.map((c) => h("li", null, `${settingTitle(c.key)}: ${privacyLabel(c.from)} → ${privacyLabel(c.to)}`))),
      yes, " ", no);
    no.addEventListener("click", () => { box.remove(); option.focus(); });
    yes.addEventListener("click", async (e) => {
      if (!e.isTrusted || !box.isConnected) return;
      panel.replaceChildren(box);
      yes.disabled = no.disabled = true;
      btns.forEach(b => b.disabled = true);
      try {
        for (const c of plan) {
          // The online setting may also narrow joins. Check the account again before each write.
          const current = await freshViewerId();
          if (!box.isConnected) return;
          if (current !== viewer) {
            all = [];
            box.replaceChildren(note("Could not verify the same account. Stopped. Reload and check your privacy settings.", true));
            return;
          }
          await rbx(SETTINGS_URL, { expectedViewer: viewer, method: "POST", body: { [c.key]: c.to }, ttl: 0, retry429: false });
          all.find(x => x.key === c.key)!.current = c.to;
        }
        box.replaceChildren(note("Saved."));
        openKey = null;
      } catch {
        all = [];
        box.replaceChildren(note("Roblox refused the change. Some settings may have changed. Check your privacy settings.", true));
      } finally {
        btns.forEach(b => b.disabled = false);
        labels();
        btns.get(key)?.focus();
      }
    });
    panel.querySelector(".rx-hm-confirm")?.remove();
    panel.append(box);
    no.focus();
  }
  for (const [key, label] of [["whoCanJoinMeInExperiences", "Who can join me"], ["whoCanSeeMyOnlineStatus", "Who sees me online"]] as [PrivacyKey, string][]) {
    const b = h("button", { type: "button", class: "rx-hm-btn", "aria-expanded": "false", onclick: () => void show(key) }, label);
    btns.set(key, b);
    bar.append(b);
  }
  return h("section", { class: "rx-hm-card", "data-rx": "privacy" }, sectionHead("Quick privacy", "Quick privacy", [bar]), panel);
}
