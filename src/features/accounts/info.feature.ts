// "More about this account" at the end of Account info: first account, Trusted Creator Program, and the theme saved on the account.
import { h, type Child, type Ctx, type Feature, type SettingId, type Start } from "../../core";
import { date } from "../../core/format";
import { read, whoIs, write } from "../../core/net";
import { enter, exit, mask, mount, oops } from "../../ui";
import { packMode } from "../look/public";
import { firstAccount, savedTheme, trustedCreator, type Theme } from "./info";

const TAB = "#settings-container .rbx-tab-content";
export const feature: Feature = { on: { any: ["account.firstAccount", "account.trustedCreator", "account.themeSwitcher"] }, pages: ["account"], when: { near: TAB } };

const FACT = { private: true, retry: false, maxAge: 600_000 } as const; // neither changes from one visit to the next
const AGAIN_MS = 30_000;
const CSS = `
.all{margin-top:24px}h3{margin:0 0 12px;font-size:20px;line-height:28px;font-weight:700;color:var(--rx-text-strong)}
.card{border:1px solid var(--rx-line);border-radius:16px;background:var(--rx-surface-1);overflow:hidden}
.row{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px 16px;padding:16px 20px}.row+.row{border-top:1px solid var(--rx-line)}
.row>:first-child{flex:1 1 260px;min-width:0}.row>:first-child b{display:block}`;

const answer = (yes: boolean, more = ""): HTMLElement => mask(h("span", null, h("b", null, yes ? "Yes" : "No"), more && h("span", { class: "muted" }, more)), "personal");

type Fact = { readonly on: SettingId; readonly title: string; readonly note: string; load(ctx: Ctx, me: number): Promise<{ value: HTMLElement; more?: string }> };
const FACTS: readonly Fact[] = [
  { on: "account.firstAccount", title: "First account", note: "If Roblox counts this as the first account you made.", load: async (ctx) => {
    const { first, since } = await read(ctx, "https://apis.roblox.com/player-hydration-service/v1/players/signed", { ...FACT, parse: firstAccount });
    return { value: answer(first, !first && since ? ` · first one made ${date(new Date(since))}` : "") };
  } },
  { on: "account.trustedCreator", title: "Trusted Creator Program", note: "If Roblox counts this account in it.", load: async (ctx) =>
    ({ value: answer(await read(ctx, "https://itemconfiguration.roblox.com/v1/permissions/action-allowed-for-item-type?trustedCreatorCheck=true&action=1&assetType=61", { ...FACT, parse: trustedCreator })) }) },
  { on: "account.themeSwitcher", title: "Theme", note: "Saved on your Roblox account, for every device.", load: themeRow },
];

async function themeRow(ctx: Ctx, me: number): Promise<{ value: HTMLElement; more: string }> {
  const url = `https://accountsettings.roblox.com/v1/themes/User/${me}`;
  const [now, mode, { segments }] = await Promise.all([read(ctx, url, { private: true, retry: false, fresh: true, parse: savedTheme }), packMode(), import("../../ui/flow.shared")]);
  let saved = now, busy = false;
  const change = async (to: Theme) => {
    const name = to.toLowerCase(), [{ confirm }, { toast }] = await Promise.all([import("../../ui/window.shared"), import("../../ui/toast.shared")]);
    const yes = await confirm({ title: `Use the ${name} theme?`, body: "This changes the theme saved on your Roblox account, on every device.", confirm: `Use ${to}`, signal: ctx.signal });
    // the row left while the question was open: the switch went off, or the page did
    if (!yes || ctx.signal.aborted || !ctx.get("account.themeSwitcher") || !choice.el.isConnected) return;
    const said = await write(ctx, url, { as: me, method: "PATCH", body: { themeType: to } });
    if (said.state === "done") {
      choice.set({ value: saved = to });
      document.body.classList.remove("light-theme", "dark-theme", "color-mode-light", "color-mode-dark");
      document.body.classList.add(`${name}-theme`, `color-mode-${name}`);
    } else if (said.state === "unknown") toast({ text: "This may have worked, Roblox did not answer. Reload the page to see.", kind: "bad" });
    else if (said.why !== "cancelled") toast({ text: said.why === "account" ? "Another account is logged in now. Nothing was changed." : "Roblox did not accept the change. Nothing was changed.", kind: "bad" });
  };
  const choice = segments<Theme>({ label: "Roblox theme", value: saved, choices: [{ value: "Light", label: "Light" }, { value: "Dark", label: "Dark" }], onChange(to) {
    choice.set({ value: saved }); // it moves when Roblox has saved it, not before
    if (busy) return;
    busy = true;
    void change(to).catch(oops).finally(() => { busy = false; });
  } });
  return { value: choice.el, more: mode && ` Your theme pack or look keeps this browser ${mode}.` };
}

const onTab = (): boolean => /^(#?!?\/?|#!\/info([/?].*)?)$/.test(location.hash);

export const start: Start = async (ctx) => {
  const me = await whoIs(ctx);
  if (!me || ctx.signal.aborted) return;
  const host = h("section", { id: "rx-account-info", hidden: true }), card = h("div", { class: "card" });
  mount(host, { signal: ctx.signal, css: CSS, closed: true }).box.append(h("div", { class: "all" }, h("h3", null, "More about this account"), card));
  const rows = FACTS.map((fact) => ({ fact, el: null as HTMLElement | null, turn: 0, asked: false, again: false, failed: false }));
  type Row = (typeof rows)[number];
  const show = () => { host.hidden = !onTab() || !rows.some((r) => r.el); };

  const ask = async (r: Row) => {
    r.asked = true; r.failed = false;
    const mine = ++r.turn;
    let got;
    try { got = await r.fact.load(ctx, me); } catch {
      if (mine !== r.turn || ctx.signal.aborted) return;
      r.failed = true;
      if (!r.again) ctx.after(AGAIN_MS, () => { if (mine === r.turn) { r.again = true; r.asked = false; look(); } });
      return;
    }
    if (mine !== r.turn || ctx.signal.aborted) return;
    const note: Child = r.fact.note + (got.more ?? ""), el = h("div", { class: "row" }, h("div", null, h("b", null, r.fact.title), h("div", { class: "small muted" }, note)), got.value);
    r.el?.remove(); // the old one can still be leaving
    r.el = el;
    card.insertBefore(el, rows.slice(rows.indexOf(r) + 1).find((x) => x.el)?.el ?? null);
    show();
    void enter(el, { from: "fade" });
  };
  const look = () => {
    show();
    for (const r of rows) {
      if (ctx.get(r.fact.on)) { if (!r.asked && onTab()) void ask(r); continue; }
      if (!r.asked) continue;
      r.asked = false; r.turn++;
      const { el } = r;
      if (el) void exit(el).then(() => { if (r.el === el) { r.el = null; show(); } });
    }
  };
  // Roblox draws a tab late and again: ours goes below it each time, and never stands alone in an empty tab
  const pane = () => document.querySelector(`${TAB}>.tab-pane`);
  ctx.place(host, { at: () => pane()?.parentElement ?? null, where: "last" });
  ctx.each(`${TAB}>.tab-pane`, (el) => {
    if (el.parentElement?.lastElementChild !== host) el.parentElement?.append(host);
    return () => { if (!pane()) host.remove(); };
  });
  ctx.watch(FACTS.map((f) => f.on), look);
  let here = onTab();
  ctx.url(() => {
    const back = !here && onTab();
    here = onTab();
    if (back) for (const r of rows) if (r.failed) r.asked = false; // coming back asks again for a row that is missing
    look();
  });
  look();
};
