// CHANGES THE ACCOUNT, off by default: two buttons under the friends row, "Who can join me" and "Who sees me online".
// Nothing is read before a press. Nothing is changed before the confirm window, which lists every change it makes.
// Adapted from RoValra (GPL-3.0) content/features/navigation/privacyToggles/{joinStatus,onlineStatus}.js @284a706, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { h, type Feature, type Start } from "../../../core";
import { ApiError, read, viewer, write } from "../../../core/net";
import { button, mount } from "../../../ui";
import { openMenu } from "../../../ui/float.shared";
import { iDown } from "../../../ui/icons";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { homeBox } from "./box";
import { FRIENDS } from "./dom";
import { JOIN, ONLINE, parsePrivacy, planPrivacy, privacyLabel, privacyResult, runPrivacy, selectable, settingTitle, type PrivacyKey, type PrivacySetting } from "./privacy-model";

export const feature: Feature = { on: "home.privacy", pages: ["home"], when: { near: FRIENDS } };

const URL = "https://apis.roblox.com/user-settings-api/v1/user-settings";
const SHORT: Readonly<Record<PrivacyKey, string>> = { [JOIN]: "Who can join me", [ONLINE]: "Who sees me online" };
/** No answer at all, or an error on Roblox's side: the change may have gone through. */
const unclear = (e: unknown): boolean => !(e instanceof ApiError) || e.status === 0 || e.status >= 500;

export const start: Start = async (ctx) => {
  const me = await viewer();
  if (!me) return;
  const host = h("section", { "data-rx": "privacy", "aria-label": "Quick privacy" }), root = mount(host, { signal: ctx.signal, closed: true, css: ".line{display:flex;flex-wrap:wrap;gap:8px;padding:0 12px}" });
  let all: PrivacySetting[] = [], busy = false;
  const label = (key: PrivacyKey) => { const now = all.find((s) => s.key === key)?.current; return now ? `${SHORT[key]}: ${privacyLabel(now)}` : SHORT[key]; };
  const names = () => { for (const [key, b] of buttons) b.set({ label: label(key) }); };

  const change = async (key: PrivacyKey, to: string) => {
    const plan = planPrivacy(key, to, all);
    if (!plan.length || busy) return;
    busy = true;
    try {
      const yes = await confirm({ title: "Change your Roblox privacy?", confirm: "Change", body: h("ul", null, plan.map((c) => h("li", null, h("b", null, settingTitle(c.key)), `: ${privacyLabel(c.from)} → ${privacyLabel(c.to)}`))) });
      if (!yes || ctx.signal.aborted) return;
      for (const [, b] of buttons) b.set({ busy: true });
      // `write` checks before each request that this account is still the one signed in
      const run = await runPrivacy(plan, (c) => write(ctx, URL, { as: me, method: "POST", body: { [c.key]: c.to } }));
      for (const c of run.done) { const s = all.find((x) => x.key === c.key); if (s) s.current = c.to; }
      if (run.stopped) all = []; // not sure any more: the next press reads again
      const said = privacyResult(run, unclear(run.error));
      toast({ text: said.text, kind: said.good ? "good" : "bad", ms: said.good ? 5000 : 0 });
    } finally {
      busy = false;
      for (const [, b] of buttons) b.set({ busy: false });
      names();
    }
  };
  const open = async (key: PrivacyKey, b: ReturnType<typeof button>) => {
    if (busy) return;
    b.set({ busy: true });
    // fresh: the user may have changed it on another device
    all = await read(ctx, `${URL}/settings-and-options`, { private: true, fresh: true, parse: parsePrivacy }).catch(() => []);
    if (ctx.signal.aborted) return;
    b.set({ busy: false }); names();
    const mine = all.find((s) => s.key === key);
    if (!mine) return void toast({ text: "Could not read your privacy settings. Nothing was changed.", kind: "bad" });
    openMenu(b.el, { label: settingTitle(key), items: selectable(mine, all.find((s) => s.key !== key)).map((o) => ({ label: o.label, checked: o.value === mine.current, onPress: () => { if (o.value !== mine.current) void change(key, o.value); } })) });
  };
  const buttons: [PrivacyKey, ReturnType<typeof button>][] = ([JOIN, ONLINE] as PrivacyKey[]).map((key) => { const b = button({ label: SHORT[key], icon: iDown, kind: "quiet", size: "s", onPress: () => void open(key, b) }); return [key, b]; });
  root.box.append(h("div", { class: "line" }, buttons.map(([, b]) => b.el)));
  homeBox(ctx, host);
};
