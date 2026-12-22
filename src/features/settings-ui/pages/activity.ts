// The Activity page: friend activity, and the friends, items and creators that are watched. Everything is kept on this device, per account.
import { h, setting, settingsReady, watchSettings } from "../../../core";
import { readFor, readKeys, watchFor, watchKeys } from "../../../core/store";
import { button, mount } from "../../../ui";
import { badge, emptyState, tabs } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { ownPage } from "../../../ui/own-page";
import { alertsOf, creatorsOf, idsOf, itemsOf, K, logOf, NAMES, namesOf } from "../activity/model";
import { adoptOld } from "../activity/store";
import { PANELS, type Data, type Env, type Panel } from "../activity/view";
import { logo } from "../logo";
import { accountBar, accountsWithData, maskOwnPage, personLabel } from "../public";

const CSS = `main{width:min(100%,900px);margin:0 auto;padding:32px 20px 72px}
header{display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin-bottom:24px}header>.k-btn{margin-left:auto}
#ac-state{margin:16px 0 20px}section h2{margin-bottom:8px;font-size:17px;line-height:24px}
.ac-top{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;margin:12px 0}.grow{flex:1 1 200px}
.rows{position:relative}.ac-row,.ac-fr,.ac-it,.ac-cr{display:flex;align-items:center;gap:12px;min-height:44px;box-shadow:inset 0 -1px var(--rx-line)}
.ac-fr,.ac-it,.ac-cr{min-height:48px;padding:6px 0}.ac-row{height:44px}
.ac-row>time{flex:0 0 170px}.ac-row>p{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}:is(.ac-fr,.ac-it,.ac-cr)>p{flex:1;min-width:0;overflow-wrap:anywhere}
.price{display:flex;align-items:center;gap:8px}.price .k-fd{width:120px}
a:not(.k-btn){color:var(--rx-text-strong);font-weight:600;text-decoration:none}a:not(.k-btn):hover{text-decoration:underline}
#ac-picker{max-height:320px;overflow-y:auto;scrollbar-width:thin}
@media (max-width:600px){.ac-row{height:auto;min-height:44px;flex-wrap:wrap;gap:0 12px}.ac-row>time{flex-basis:100%}.ac-it{flex-wrap:wrap}}`;
ownPage();
const host = h("div");
document.body.append(host);
const root = mount(host, { css: CSS }), life = { signal: root.signal };
const KEYS = Object.values(K);

let who: Awaited<ReturnType<typeof accountsWithData>> = { ids: [], names: {}, signedIn: null }, viewing: number | null = null, picked = false, looked = 0;
let data: Data | null = null, panel: Panel | null = null, turn = new AbortController();
const bar = h("div"), state = h("p", { id: "ac-state", class: "muted" }), view = h("div");
const main = h("main", null, h("header", null, logo(32), h("div", null, h("h1", null, "Activity"), h("p", { class: "muted" }, "Kept on this device only. Nothing is uploaded.")), button({ label: "Notification settings", kind: "quiet", href: "options.html#g-Notifications" }).el), bar, state, view);

function top(): void {
  bar.replaceChildren(accountBar({ select, badge }, { ...who, viewing, what: "activity", onPick: (id) => { picked = true; void show(id); } }));
  const on = (v: unknown) => (v ? "On" : "Off");
  state.textContent = [`Friend activity: ${on(setting("notify.friends"))}`, `Trades: ${on(setting("notify.trades"))}`, `Item notifier: ${on(setting("notify.items"))}`,
    `Quiet hours: ${setting("notify.quiet") ? `${setting("notify.quietFrom")}:00 to ${setting("notify.quietTo")}:00` : "Off"}`].join(" · ");
}
const parse = (uid: number, v: Record<string, unknown>, names: unknown): Data => ({ uid, log: logOf(v[K.log]), alerts: alertsOf(v[K.alerts], Date.now()), friends: idsOf(v[K.friends]), pins: idsOf(v[K.pins]), items: itemsOf(v[K.items]), creators: creatorsOf(v[K.creators]), names: namesOf(names) });

async function show(uid: number | null): Promise<void> {
  turn.abort();
  const mine = turn = new AbortController(), { signal } = mine;
  viewing = uid; data = null; panel = null;
  top();
  if (uid === null) { view.replaceChildren(emptyState({ title: "No activity saved", text: "Sign in to Roblox in this browser to start." })); return; }
  let stored: Record<string, unknown> = {}, names: unknown;
  const ready = () => { data = parse(uid, stored, names); panel?.sync(); };
  // listen first: a change during the read is newer than the read
  const newer: Record<string, unknown> = {};
  signal.addEventListener("abort", watchFor(uid, KEYS, (now) => { Object.assign(newer, now); if (data) { stored = { ...stored, ...now }; ready(); } }), { once: true });
  signal.addEventListener("abort", watchKeys([NAMES], (now) => { names = now[NAMES]; if (data) ready(); }), { once: true });
  try {
    const [v, n] = await Promise.all([readFor(uid, KEYS), readKeys([NAMES])]);
    if (signal.aborted) return;
    stored = { ...v, ...newer }; names ??= n[NAMES]; ready();
  } catch {
    if (!signal.aborted) view.replaceChildren(emptyState({ title: "The saved activity could not be read", text: "Nothing was changed.", action: button({ label: "Try again", kind: "primary", onPress: () => void show(uid) }).el }));
    return;
  }
  let inside = new AbortController();
  signal.addEventListener("abort", () => inside.abort(), { once: true });
  type Tab = keyof typeof PANELS;
  const env = (): Env => ({ uid, mine: uid === who.signedIn, who: setting("streamer.preset") === "off" ? personLabel(uid, who.names) : "this account", signal: inside.signal, data: () => data! });
  const pages = tabs<Tab>({ label: "Activity", value: (location.hash.slice(1) in PANELS ? location.hash.slice(1) : "log") as Tab, tabs: [{ value: "log", label: "Friend activity" }, { value: "alerts", label: "Item alerts" }, { value: "friends", label: "Friends" }, { value: "items", label: "Items" }, { value: "creators", label: "Creators" }],
    panel(t) { inside.abort(); inside = new AbortController(); if (location.hash.slice(1) !== t && (t !== "log" || location.hash)) history.replaceState(null, "", `#${t}`); return (panel = PANELS[t](env())).el; } });
  view.replaceChildren(pages.el);
}

async function people(): Promise<void> {
  looked = Date.now();
  const before = who.signedIn;
  who = await accountsWithData(life, "rx.nt.");
  if (who.signedIn) await adoptOld(who.signedIn).catch(() => {}); // the old lists stay where they are and are tried again next time
  const next = picked && viewing !== null && who.ids.includes(viewing) ? viewing : who.signedIn ?? who.ids[0] ?? null;
  if (next !== viewing || before !== who.signedIn || !data) await show(next); else top();
}
settingsReady().then(async () => {
  maskOwnPage(["friends"]);
  watchSettings(() => { top(); panel?.sync(); });
  root.box.append(main);
  await people();
}).catch(() => { root.box.replaceChildren(emptyState({ title: "Activity could not be loaded", text: "Nothing was changed.", action: button({ label: "Try again", kind: "primary", onPress: () => location.reload() }).el })); });
// the account may have been switched in another tab: look again when this one is shown, at most once a minute
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - looked > 60_000) void people().catch(() => {}); });
