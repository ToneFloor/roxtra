// Three real screens, drawn with the kit only. Names and numbers are made up.
import * as ui from "./all";
const { h } = ui;

const SHELL = `.top{position:sticky;top:0;z-index:1;height:48px;background:var(--rx-surface-1);box-shadow:0 1px var(--rx-line)}.top>div{display:flex;align-items:center;gap:28px;max-width:1160px;height:100%;margin:0 auto;padding:0 24px;font-weight:600;color:var(--rx-text-strong)}.top i{display:block;width:64px;height:10px;border-radius:5px;background:var(--rx-surface-3)}.top i:first-child{width:26px;height:26px;border-radius:7px}.top i:last-child{margin-left:auto;width:28px;height:28px;border-radius:50%}
.page{max-width:1160px;margin:0 auto;padding:32px 24px 80px}`;
const top = () => h("div", { class: "top" }, h("div", null, h("i"), h("i"), h("i"), h("i"), h("i")));

// ── settings ───────────────────────────────────────────────────────────────────
interface Opt { label: string; text: string; ctl: HTMLElement; more?: string }
export function settings(host: HTMLElement): void {
  const { box } = ui.mount(host, { css: `${SHELL}
.hd{display:flex;align-items:center;gap:24px;margin-bottom:36px}.hd>:last-child{margin-left:auto;width:280px}
.cols{display:grid;grid-template-columns:220px minmax(0,1fr);gap:56px}
nav{position:relative;align-self:start}nav>.hl{position:absolute;border-radius:var(--rx-r2);background:var(--rx-surface-3)}
nav>button{position:relative;display:flex;align-items:center;gap:12px;width:100%;height:44px;padding:0 14px;border:0;border-radius:var(--rx-r2);background:none;color:var(--rx-text);font-weight:600;cursor:pointer}nav>button>svg{color:var(--rx-text-muted)}nav>button[aria-current]{color:var(--rx-text-strong)}nav>button[aria-current]>svg{color:var(--rx-text-strong)}
nav>button>.num{margin-left:auto;font-size:12px;font-weight:400;color:var(--rx-text-muted)}
.intro{margin:4px 0 20px;color:var(--rx-text-muted)}
.opt{padding:18px 0;box-shadow:0 1px var(--rx-line)}.opt>.ln{display:flex;align-items:center;gap:32px}.opt>.ln>div:first-child{flex:1;min-width:0}.opt h3{font-size:15px;line-height:20px}.opt p{margin-top:2px;max-width:58ch;color:var(--rx-text-muted)}
.opt [aria-controls]{min-height:32px;justify-content:flex-start;gap:4px;font-size:13px;color:var(--rx-text-muted)}
.sub{margin:28px 0 0;font-size:13px;font-weight:600;color:var(--rx-text-muted)}` });
  const t = (label: string, checked: boolean) => ui.toggle({ label, hideLabel: true, checked, onChange() {} }).el;
  const opt = (o: Opt) => h("div", { class: "opt" }, h("div", { class: "ln" }, h("div", null, h("h3", null, o.label), h("p", null, o.text)), o.ctl), o.more ? ui.disclosure({ label: "Details", body: h("p", null, o.more) }).el : null);
  const servers = () => [h("h1", null, "Servers"), h("p", { class: "intro" }, "What the server list on a game page shows, and how you join."),
    opt({ label: "Better server list", text: "Sort, filter and see ping for every open server.", ctl: t("Better server list", true), more: "Roblox gives 100 servers at a time. ROXTRA asks for more only when you press Load more." }),
    opt({ label: "Sort by", text: "The order you see first.", ctl: ui.select({ label: "Sort by", hideLabel: true, value: "ping", choices: [{ value: "ping", label: "Best ping" }, { value: "few", label: "Fewest players" }, { value: "most", label: "Most players" }], onChange() {} }).el }),
    opt({ label: "Server region", text: "Shows the nearest big city when you ask for it.", ctl: t("Server region", false) }),
    h("div", { class: "sub" }, "Joining"),
    opt({ label: "Quick join", text: "A small arrow next to Play: emptiest, best ping or random.", ctl: t("Quick join", true) }),
    opt({ label: "Minimum players", text: "Quick join skips servers with fewer people.", ctl: h("div", { style: "width:220px" }, ui.slider({ label: "Minimum players", hideLabel: true, min: 0, max: 20, value: 6 }).el) }),
    opt({ label: "Remember recent servers", text: "Lets you go back to a server you just left. Stays on this computer.", ctl: t("Remember recent servers", true) })];
  const view = h("div", { style: "position:relative" }), hl = h("div", { class: "hl" }), nav = h("nav", { "aria-label": "Settings" }, hl);
  const all: [string, string, number][] = [["Look and theme", ui.iPalette, 14], ["Servers", ui.iServer, 9], ["Friends", ui.iPeople, 11], ["Buying", ui.iBolt, 8], ["Accounts", ui.iPerson, 5], ["Privacy", ui.iLock, 7], ["Manage", ui.iGear, 4]];
  all.forEach(([label, ic, n], i) => { const b = h("button", { type: "button", "aria-current": i === 1 ? "page" : null, onclick: (e: MouseEvent) => { if (!ui.real(e)) return; for (const o of nav.querySelectorAll("[aria-current]")) o.removeAttribute("aria-current"); b.setAttribute("aria-current", "page"); ui.glide(hl, b); void ui.swap(view, i === 1 ? servers() : [h("h1", null, label), h("p", { class: "intro" }, `${n} settings`)], { from: "down" }); } }, ui.icon(ic), label, h("span", { class: "num" }, n)); nav.append(b); });
  view.append(...servers());
  box.append(top(), h("div", { class: "page" }, h("div", { class: "hd" }, h("h1", null, "Settings"), ui.segments({ label: "Settings of", value: "rx", choices: [{ value: "rb", label: "Roblox" }, { value: "rx", label: "ROXTRA" }], onChange() {} }).el, h("div", null, ui.searchField({ label: "Search all settings", onSearch() {} }).el)), h("div", { class: "cols" }, nav, view)));
  ui.glide(hl, nav.children[2] as HTMLElement);
}

// ── servers ────────────────────────────────────────────────────────────────────
interface Server { id: string; players: number; max: number; ping: number; fps: number; city: string; friends: string[]; faces: string[] }
const CITY = ["Frankfurt", "London", "Paris", "Amsterdam", "Warsaw", "Ashburn"], NAMES = ["Mika", "Sol", "Juno", "Remy", "Ada", "Tove", "Nils", "Pia", "Otto", "Lux"];
const made: Server[] = Array.from({ length: 214 }, (_, i) => ({ id: `s${i}`, players: 6 + ((i * 7) % 24), max: 30, ping: 18 + i * 3 + ((i * 13) % 9), fps: 60 - ((i * 5) % 14), city: CITY[(i * 3) % 6] ?? "", friends: i === 1 ? ["Mika", "Sol"] : i === 6 ? ["Juno"] : [], faces: Array.from({ length: 5 }, (_, k) => NAMES[(i * 3 + k) % 10] ?? "") }));
export function servers(host: HTMLElement): void {
  const { box, signal } = ui.mount(host, { css: `${SHELL}
.game{display:grid;grid-template-columns:440px 1fr;gap:32px;margin-bottom:36px}.pic{height:248px;border-radius:var(--rx-r3);background:var(--rx-surface-3)}
.game h1{margin:4px 0 6px}.game .stat{display:flex;gap:32px;margin:20px 0 24px}.game .stat b{display:block;font-size:18px;line-height:24px}.act{display:flex;gap:8px}
.tools{display:flex;align-items:center;gap:8px;margin-bottom:16px}.tools>.sp{flex:1}
.sv{display:flex;flex-direction:column;height:100%;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}
.sv .faces{display:flex}.sv .faces>*{margin-right:-8px;box-shadow:0 0 0 2px var(--rx-surface-1)}
.sv .faces>.more{position:relative;display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:var(--rx-surface-3);font-size:12px;font-weight:600;color:var(--rx-text-muted)}
.sv .cnt{display:flex;align-items:baseline;gap:6px;margin:14px 0 8px}.sv .cnt b{font-size:16px}
.sv .inf{display:flex;align-items:center;gap:8px;margin:12px 0 0;font-size:13px;color:var(--rx-text-muted)}.sv .fr{margin-top:4px;font-size:13px;color:var(--rx-text-strong);font-weight:600}
.sv .end{display:flex;gap:4px;margin-top:auto}.sv .end>:first-child{flex:1}` });
  let sort = "ping", noFull = false, only = false, shown = [...made];
  const count = ui.rollingNumber(shown.length);
  const face = (s: Server) => h("div", { class: "faces" }, ...s.faces.slice(0, 4).map((n) => ui.avatar({ name: n, size: 36 })), s.players > 4 ? h("span", { class: "more" }, `+${s.players - 4}`) : null);
  const row = (s: Server) => { const m = ui.iconButton({ icon: ui.iMore, label: "More", onPress: () => ui.openMenu(m.el, { label: "Server", items: [{ label: "Copy link", icon: ui.iLink, onPress: () => ui.toast({ text: "Copied the server link", kind: "good" }) }, { label: "Pin to top", icon: ui.iPin, onPress() {} }, { label: "Show region", icon: ui.iInfo, hint: "1 of 10", onPress() {} }] }) });
    return h("div", { class: "sv" }, face(s), h("div", { class: "cnt num" }, h("b", null, s.players), h("span", { class: "muted" }, `of ${s.max} players`)), ui.progress({ label: "Players", value: s.players / s.max }).el, h("div", { class: "inf num" }, ui.badge(`${s.ping} ms`, { tone: s.ping < 90 ? "good" : s.ping < 220 ? "warn" : "bad", dot: true }), `${s.fps} fps`, h("span", null, s.city)), s.friends.length ? h("div", { class: "fr" }, `${s.friends.join(" and ")} ${s.friends.length > 1 ? "are" : "is"} here`) : null, h("div", { class: "end" }, ui.button({ label: "Join", size: "m" }).el, m.el)); };
  const grid = ui.list({ label: "Servers", items: shown, key: (s) => s.id, row, rowHeight: 236, gap: 16, minWidth: 250, signal });
  const draw = () => { shown = made.filter((s) => (!noFull || s.players < s.max - 4) && (!only || s.friends.length)).sort((a, b) => (sort === "ping" ? a.ping - b.ping : sort === "few" ? a.players - b.players : b.players - a.players)); grid.items(shown); count.set({ value: shown.length }); };
  const full = ui.chip({ label: "Hide full", pressed: false, onPress: () => { noFull = !noFull; full.set({ pressed: noFull }); draw(); } }), fr = ui.chip({ label: "With friends", count: 2, pressed: false, onPress: () => { only = !only; fr.set({ pressed: only }); draw(); } });
  const stat = (n: string, t: string) => h("div", null, h("b", { class: "num" }, n), h("span", { class: "muted" }, t));
  box.append(top(), h("div", { class: "page" },
    h("div", { class: "game" }, h("div", { class: "pic" }), h("div", null, h("span", { class: "muted" }, "By Blue Brick Studio"), h("h1", null, "Tower Climb"), h("p", { class: "muted" }, "One hundred floors, thirty players, one way up."), h("div", { class: "stat" }, stat("5,914", "playing"), stat("94%", "liked it"), stat("2h 40m", "you played")), h("div", { class: "act" }, ui.button({ label: "Join best server", kind: "primary", icon: ui.iPlay }).el, ui.iconButton({ icon: ui.iStar, label: "Favourite", kind: "normal", pressed: true }).el))),
    ui.tabs({ label: "Game", value: "servers", tabs: [{ value: "about", label: "About" }, { value: "store", label: "Store" }, { value: "servers", label: "Servers" }], panel: (v) => (v === "servers" ? [h("div", { class: "tools" }, h("h2", null, count.el, " servers"), h("span", { class: "sp" }), fr.el, full.el, ui.select({ label: "Sort", value: "ping", choices: [{ value: "ping", label: "Best ping" }, { value: "few", label: "Fewest players" }, { value: "most", label: "Most players" }], onChange: (s) => { sort = s; draw(); } }).el, ui.iconButton({ icon: ui.iRefresh, label: "Refresh" }).el), grid.el] : ui.emptyState({ title: v })) }).el));
}

// ── accounts ───────────────────────────────────────────────────────────────────
export function accounts(host: HTMLElement): void {
  servers(host);
  const CSS = `.ac{display:flex;align-items:center;gap:12px;height:64px;margin:0 -12px;padding:0 4px 0 12px;border-radius:var(--rx-r2);cursor:pointer;width:calc(100% + 24px);border:0;background:none;text-align:start}.ac .who{flex:1;min-width:0}.ac b{display:flex;align-items:center;gap:8px;line-height:20px}.ac .who>span{display:block;font-size:13px;color:var(--rx-text-muted)}.ac svg{color:var(--rx-text-muted)}
.ac>[style*="--ring"]{box-shadow:0 0 0 2px var(--rx-surface-1),0 0 0 4px var(--ring,transparent)}.foot{display:flex;align-items:center;gap:8px;margin-top:12px;padding-top:16px;box-shadow:0 -1px var(--rx-line);font-size:13px;color:var(--rx-text-muted)}.foot>:last-child{margin-left:auto}`;
  const people: [string, string, string, string][] = [["Mika", "mika_builds", "Main", "#4cc274"], ["Sol", "sol_trades", "Trading", "#e5a823"], ["Juno", "junoplays", "", ""], ["Remy", "remy_test", "Testing", "#6aa5ff"]];
  const rows = people.map(([n, u, tag, ring], i) => { const av = ui.avatar({ name: n, size: 40 }); if (ring) av.style.setProperty("--ring", ring); return h("button", { type: "button", class: "ac tint", "aria-current": i === 0 ? "true" : null }, av, h("span", { class: "who" }, h("b", null, n, tag ? ui.badge(tag) : null), h("span", null, `@${u}`)), i === 0 ? ui.badge("Signed in", { tone: "good", dot: true }) : null, h("span", { style: "width:32px;display:grid;place-items:center" }, i === 0 ? ui.icon(ui.iCheck) : null)); });
  ui.openDialog({ title: "Switch account", size: "s", css: CSS, body: [h("div", null, ...rows), h("div", { style: "height:8px" }), ui.button({ label: "Add account", icon: ui.iPlus, wide: true }).el, h("div", { class: "foot" }, ui.icon(ui.iLock, 16), "Locked with your passphrase", ui.button({ label: "Manage", kind: "quiet", size: "s" }).el)] });
}

/** The one window that takes nothing from the theme. */
export function question(host: HTMLElement): void {
  servers(host);
  void ui.confirm({ title: "Buy Red Racing Helmet?", body: h("p", null, "It costs ", h("b", null, "250 Robux"), ". You keep 1,340 Robux after this."), confirm: "Buy for 250" });
}
