// Three things about your account that Roblox knows and does not show, at the end of Account info: if it is your first one, if it is in the
// Trusted Creator Program, and the theme saved on it. Only the theme can CHANGE THE ACCOUNT, after a confirm.
// Adapted from RoValra (GPL-3.0) src/content/features/settings/roblox/{firstAccount,legacyThemeSwitcher}.js @4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type SettingId, type Start } from "../../core";
import { date } from "../../core/format";
import { read, whoIs, write } from "../../core/net";
import { enter, exit, mask, mount } from "../../ui";
import { segments } from "../../ui/flow.shared";
import { toast } from "../../ui/toast.shared";
import { confirm } from "../../ui/window.shared";
import { packMode } from "../look/public";
import { firstAccount, savedTheme, trustedCreator, type Theme } from "./info";

const TAB = "#settings-container .rbx-tab-content", PANE = `${TAB}>.tab-pane`;
export const feature: Feature = { on: { any: ["account.firstAccount", "account.trustedCreator", "account.themeSwitcher"] }, pages: ["account"], when: { near: TAB } };

// the sizes of Roblox's own headings and cards on this page
const CSS = `.all{padding:3px 0 24px}.all h3{margin-bottom:11px;font-weight:700}.card{border:1px solid var(--rx-line);border-radius:16px}.row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 24px;padding:16px 20px}.row+.row{border-top:1px solid var(--rx-line)}.row>:first-child{flex:1 1 240px}b{font-weight:700}.small{line-height:18px}`;
export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  const host = h("section", { id: "rx-account-info" }), card = h("div", { class: "card" }), all = h("div", { class: "all", hidden: true }, h("h3", null, "More about this account"), card), rows = new Map<SettingId, HTMLElement>();
  mount(host, { closed: true, signal: ctx.signal, css: CSS }).box.append(all);
  const THEME = `https://accountsettings.roblox.com/v1/themes/User/${me}`;
  const ask = <T>(url: string, parse: (raw: unknown) => T, fresh = false) => read(ctx, url, { private: true, maxAge: 600_000, fresh, retry: false, parse });
  const row = (title: string, note: string, value: HTMLElement) => h("div", { class: "row" }, h("div", null, h("b", null, title), h("div", { class: "small muted" }, note)), value);
  const answer = (yes: boolean, more: string | null = null) => mask(h("span", null, h("b", null, yes ? "Yes" : "No"), more && h("span", { class: "muted" }, more)), "personal");

  const theme = (saved: Theme, pack: string): HTMLElement => {
    let now = saved, busy = false;
    const pick = segments<Theme>({ label: "Roblox theme", value: now, choices: [{ value: "Light", label: "Light" }, { value: "Dark", label: "Dark" }], onChange: (to) => {
      pick.set({ value: now }); // it moves when Roblox has saved it
      if (to !== now && !busy) { busy = true; void change(to).finally(() => { busy = false; }); }
    } });
    const change = async (to: Theme) => {
      if (!await confirm({ title: `Use the ${to.toLowerCase()} theme?`, body: "This changes the theme saved on your Roblox account, on every device.", confirm: `Use ${to}` }) || ctx.signal.aborted) return;
      const o = await write(ctx, THEME, { as: me, method: "PATCH", body: { themeType: to } });
      if (o.state === "done") {
        pick.set({ value: now = to });
        for (const [light, dark] of [["light-theme", "dark-theme"], ["color-mode-light", "color-mode-dark"]] as const) document.body.classList.replace(to === "Dark" ? light : dark, to === "Dark" ? dark : light);
      } else toast({ kind: "bad", text: o.state === "unknown" ? "This may have worked, Roblox did not answer. Reload the page to see." : o.why === "account" ? "Another account is logged in now. Nothing was changed." : "Roblox did not accept the change. Nothing was changed." });
    };
    return row("Theme", `Saved on your Roblox account, for every device.${pack && ` Your theme pack or look keeps this browser ${pack}.`}`, pick.el);
  };
  // a row comes when Roblox has said it; no answer, no row
  const ROWS: [SettingId, () => Promise<HTMLElement>][] = [
    ["account.firstAccount", () => ask("https://apis.roblox.com/player-hydration-service/v1/players/signed", firstAccount).then(({ first, since }) =>
      row("First account", "If Roblox counts this as the first account you made.", answer(first, since && !first ? ` · first one made ${date(since)}` : null)))],
    ["account.trustedCreator", () => ask("https://itemconfiguration.roblox.com/v1/permissions/action-allowed-for-item-type?trustedCreatorCheck=true&action=1&assetType=61", trustedCreator).then((yes) => row("Trusted Creator Program", "If Roblox counts this account in it.", answer(yes)))],
    ["account.themeSwitcher", () => Promise.all([ask(THEME, savedTheme, true), packMode()]).then(([saved, pack]) => theme(saved, pack))],
  ];
  const asked = new Set<SettingId>(), late = new Set<SettingId>();
  const draw = () => {
    for (const [id, make] of ROWS) {
      const el = rows.get(id);
      if (!ctx.get(id)) { asked.delete(id); rows.delete(id); if (el) void exit(el); all.hidden = !rows.size; continue; }
      if (asked.has(id)) continue;
      asked.add(id);
      void make().then((made) => {
        if (!asked.has(id) || rows.has(id)) return;
        rows.set(id, made);
        all.hidden = false;
        card.insertBefore(made, ROWS.slice(ROWS.findIndex(([x]) => x === id) + 1).map(([x]) => rows.get(x)).find(Boolean) ?? null);
        void enter(made, { from: "fade" });
      }).catch(() => { asked.delete(id); if (!late.has(id)) { late.add(id); ctx.after(30_000, show); } }); // once more by itself
    }
  };
  const show = () => { host.hidden = !/^(?:#!?\/?|#!\/info(?:[/?].*)?)?$/.test(location.hash); if (!host.hidden) draw(); };
  show(); ctx.url(show);
  ctx.watch(ROWS.map(([id]) => id), show);
  // Not "last" in the tab: that is empty when we come first, and Roblox adds its pane after us. A pane that comes later goes above us again.
  ctx.place(host, { at: PANE, where: "after" });
  ctx.each(PANE, () => { if (host.isConnected && host.nextElementSibling) host.parentElement!.append(host); });
};
