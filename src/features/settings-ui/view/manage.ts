// Manage settings: ROXTRA's pages, presets, backup, reset, about. One file in f/, loaded when it is opened; it draws with the page's own kit.
import type * as Kit from "./kit";
import type { FriendData } from "../friends";
import { FRIEND_DATA_KEY, planImport } from "../../../core/settings/import";
import { CSS_ID } from "../../../core/settings/rules";
import { download } from "../../../core/format";
import { importReport, MAX_FILE } from "../import";
import type { Opt, Values } from "../model";
import { presetPatch, type PresetName } from "../presets";
import { resetPlan, type Patch, type Undo } from "../save";
import type { SettingsStore } from "../store";

export type ManageEnv = {
  box: HTMLElement; signal: AbortSignal; inRoblox: boolean;
  /** Shown here. */
  opts: readonly Opt[];
  store: SettingsStore; friends: FriendData; defaults: Values; values(): Values;
  apply(patch: Patch, text: string): Promise<boolean>;
  commit(patch: Patch, expected?: Patch): Promise<boolean>;
  offer(text: string, u: Undo): void;
  title(id: string): string;
};
const isFile = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const some = (n: number) => `${n} setting${n === 1 ? "" : "s"}`;

/** A file merged into this browser. Split from the drawing, so a test can run it. */
export async function importFile(text: string, e: Pick<ManageEnv, "opts" | "inRoblox" | "values" | "commit" | "friends" | "title">): Promise<{ title: string; lines: (string | string[])[]; css: string | null; saved: boolean } | null> {
  let data: unknown;
  try { data = JSON.parse(text); } catch { return null; }
  if (!isFile(data)) return null;
  const plan = planImport(data, e.values(), e.inRoblox), here = new Set(e.opts.map((o) => o.id));
  const patch = Object.fromEntries(Object.entries(plan.apply).filter(([id]) => here.has(id))) as Patch;
  const saved = !Object.keys(patch).length || await e.commit(patch, plan.expected as Patch);
  const friends: (string | string[])[] = [], file = data[FRIEND_DATA_KEY];
  if (file !== undefined) {
    if (!isFile(file) || file["v"] !== 1 || !isFile(file["accounts"])) friends.push("The friend data in this file was not valid and was skipped.");
    else try {
      const { accounts: n, left } = await e.friends.merge(file);
      friends.push(n ? `Friend pins, Best friends, titles and categories merged for ${n} account${n === 1 ? "" : "s"}.` : "Friend data: nothing new to add.");
      if (left.length) friends.push("These did not fit and were left out:", [...left]);
    } catch { friends.push("The friend data in this file couldn't be saved."); }
  }
  return { ...importReport(plan, saved, friends, e.title, e.inRoblox), css: e.inRoblox ? null : plan.css, saved };
}

export function mountManage(kit: typeof Kit, e: ManageEnv): { sync(): void; about(): void } {
  const { button, collapse, confirm, disclosure, h, openDialog, real, textField, toast } = kit, { box, inRoblox } = e;
  const block = (title: string, ...rest: Kit.Child[]) => h("section", { class: "part" }, h("h2", null, title), h("div", { class: "in" }, rest));
  const act = (label: string, text: string, ...right: Kit.Child[]) => h("div", { class: "action" }, h("div", null, h("b", null, label), h("p", { class: "muted" }, text)), right);
  const id = <T extends { el: HTMLElement }>(name: string, c: T): T => { c.el.id = name; return c; };

  // ── presets: what would change is there to read before you press ──
  const make = (name: PresetName, label: string, text: string) => {
    const items = h("ul", { class: "changes" });
    let patch: Record<string, unknown> = {};
    const fill = () => items.replaceChildren(...Object.entries(patch).map(([k, on]) => h("li", null, h("b", null, on ? "On" : "Off"), e.title(k))));
    const go = id(`preset-${name}`, button({ label: "", onPress: () => { const p = presetPatch(e.opts, name, e.values()), n = Object.keys(p).length; if (n) void e.apply(p, `${label}: ${some(n)} changed`); } }));
    const review = disclosure({ label: "Review changes", body: items, onToggle: (open) => { if (open) fill(); } });
    return { el: h("div", null, act(label, text, go.el), review.el), sync() {
      patch = presetPatch(e.opts, name, e.values());
      const n = Object.keys(patch).length;
      go.set({ label: n ? `Change ${some(n)}` : "Already applied", disabled: !n });
      go.el.setAttribute("aria-label", `${label}. ${n ? `Change ${some(n)}` : "Already applied"}`);
      review.el.hidden = !n;
      fill();
    } };
  };
  const presets = [
    make("recommended", "Recommended setup", inRoblox ? "Use the recommended choices for settings available here. Account actions stay unchanged." : "Turn on everyday features and turn off account actions like Copy outfit. Keep your account switcher preference."),
    make("minimal", "Minimal", inRoblox ? "Keep outfit previews, Power Search, ad hiding and faster pages. Account actions stay unchanged." : "Keep outfit previews, Power Search, ad hiding and faster pages. Keep your account switcher preference."),
  ];

  // ── backup ──
  const file = h("input", { type: "file", id: "file", accept: "application/json,.json", hidden: true });
  const save = id("export", button({ label: "Export", onPress: async () => {
    save.set({ busy: true });
    try {
      const { "streamer.last": _, ...settings } = e.values(), friends = await e.friends.collect();
      download("roxtra-settings.json", JSON.stringify(friends ? { ...settings, [FRIEND_DATA_KEY]: friends } : settings, null, 2), "application/json");
    } catch { toast({ text: "Couldn't read friend data. Settings were not exported.", kind: "bad" }); }
    save.set({ busy: false });
  } }));
  const load = id("import", button({ label: "Import", onPress: () => file.click() }));
  file.addEventListener("change", async (ev) => {
    const f = file.files?.[0];
    file.value = "";
    if (!f || !ev.isTrusted) return; // a page script can put a file in here and send the event
    if (f.size > MAX_FILE) { toast({ text: "That file is too big for a settings file", kind: "bad" }); return; }
    load.set({ busy: true });
    const r = await f.text().then((t) => importFile(t, e)).catch(() => null);
    load.set({ busy: false });
    if (r) report(r); else toast({ text: "That is not a settings file", kind: "bad" });
  }, { signal: e.signal });

  function report(r: NonNullable<Awaited<ReturnType<typeof importFile>>>): void {
    const { css } = r, body = h("div", null, r.lines.map((l, i) => (Array.isArray(l) ? h("ul", { class: "changes" }, l.map((x) => h("li", null, x))) : h("p", { role: i || r.saved ? null : "alert" }, l))));
    const close = id("imp-close", button({ label: "Close", kind: css === null ? "primary" : "normal", onPress: () => d.close() })), actions = [close.el];
    if (css !== null) {
      const see = textField({ label: "Custom CSS from the file (read only)", rows: 6, value: css });
      see.input.setAttribute("readonly", "");
      const shown = h("div", null, see.el);
      body.append(shown);
      const use = id("imp-css", button({ label: "Apply this custom CSS", kind: "primary", onPress: async (ev) => {
        if (!real(ev, 0.95)) return;
        use.set({ busy: true });
        const ok = await e.commit({ [CSS_ID]: css });
        use.set({ busy: false, label: ok ? "Applied" : "Couldn't save CSS. Try again", disabled: ok });
        if (ok) void collapse(shown, false);
      } }));
      actions.push(use.el);
    }
    // in the page's top layer, not in the panel: the file may just have switched the panel off
    const d = openDialog({ title: r.title, body, actions, css: ".k-md p+p,.k-md ul{margin-top:10px}.k-md li{padding:2px 0 2px 14px;text-indent:-14px}.k-md li::before{content:'•  '}.k-md .k-fd{margin-top:14px}" });
    d.el.id = "imp"; d.body.id = "imp-body";
  }

  // ── reset ──
  const reset = id("reset", button({ label: inRoblox ? "Reset settings" : "Reset all settings", kind: "danger", onPress: async () => {
    if (!await confirm({ signal: e.signal, title: inRoblox ? "Reset the settings shown here?" : "Reset all settings?", body: `Every setting${inRoblox ? " shown here" : ", custom CSS included,"} goes back to its default. You can undo it right after.`, confirm: "Reset", danger: true })) return;
    const cur = e.values(), plan = resetPlan(e.opts.map((o) => o.id), cur, e.defaults), last = cur["streamer.last"];
    try { await e.store.reset(); } catch { toast({ text: "Couldn't reset", kind: "bad" }); return; }
    const text = inRoblox ? "All settings shown here reset" : "All settings reset";
    if (plan) e.offer(text, last === undefined || (inRoblox && plan.undo["streamer.preset"] !== "off") ? plan : { ...plan, undo: { ...plan.undo, "streamer.last": last } }); else toast({ text });
  } }));

  const about = h("section", { class: "part", id: "about" }, h("h2", null, "About"), h("div", { class: "in" },
    h("p", null, h("b", null, `ROXTRA ${chrome.runtime.getManifest().version}`), " · License: GPL-3.0"),
    h("p", { class: "muted" }, "ROXTRA's feature list was informed by studying RoGold's behavior; no RoGold code is used."),
    h("p", { class: "muted" }, "Ideas also from BTRoblox, RoSeal, RoValra and RoAvatar (no code)."),
    h("p", { class: "muted" }, "Contains three.js, Draco and TweetNaCl.js.", ...(inRoblox ? [] : [" ", h("a", { href: "/licences.txt", target: "_blank", rel: "noreferrer" }, "Their licences")])), // a web page may not open our files
    h("p", { class: "muted" }, "Private build: not for distribution")));
  const page = (name: string, label: string) => id(`${name}-link`, button({ label, href: `${name}.html` })).el;
  box.replaceChildren(
    ...(inRoblox ? [] : [block("ROXTRA pages", h("div", { class: "tools" }, page("playtime", "Playtime"), page("activity", "Activity"), page("accounts", "Accounts")))]),
    block("Presets", presets.map((p) => p.el)),
    block("Backup", h("p", { class: "muted" }, "Export your settings and saved friend pins, categories and titles. Import merges these friend details with those on this device."), h("div", { class: "tools" }, save.el, load.el, file)),
    block("Reset", act("Restore default settings", inRoblox ? "Only the settings shown here." : "Everything on this page, custom CSS included.", reset.el)), about);
  const sync = () => { if (!box.hidden) for (const p of presets) p.sync(); };
  sync();
  return { sync, about: () => about.scrollIntoView({ block: "start" }) };
}
