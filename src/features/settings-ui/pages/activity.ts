// The Activity page: friend activity, and the friends, items and creators that are watched. Everything is kept on this device, per account.
import { h, hides, setting, settingsReady, watchSettings } from "../../../core";
import { back } from "../../../core/again";
import { readFor, readKeys, watchFor, watchKeys } from "../../../core/store";
import { button, mount } from "../../../ui";
import { badge, emptyState, failed, skeleton, tabs } from "../../../ui/flow.shared";
import { select } from "../../../ui/float.shared";
import { ownPage } from "../../../ui/own-page";
import { alertsOf, creatorsOf, idsOf, itemsOf, K, logOf, NAMES, namesOf } from "../activity/model";
import { adoptOld } from "../activity/store";
import { PANELS, type Data, type Env, type Panel } from "../activity/view";
import { maskOwnPage } from "../../look/public";
import { accountBar, accountsWithData, pageHead, personLabel } from "../public";

const CSS = `main{width:min(100%,900px);margin:0 auto;padding:32px 24px 64px}
header{margin-bottom:32px}
#ac-state{margin:16px 0 20px}section h2{margin-bottom:8px}
.ac-top{display:flex;flex-wrap:wrap;align-items:flex-start;gap:8px;margin:12px 0}.grow{flex:1 1 200px}
.rows{position:relative}.ac-row,.ac-fr,.ac-it,.ac-cr{display:flex;align-items:center;gap:12px;min-height:44px;box-shadow:inset 0 -1px var(--rx-line)}
.ac-fr,.ac-it,.ac-cr{min-height:48px;padding:6px 0}.ac-row{height:44px}
.ac-row>time{flex:0 0 170px}.ac-row>p{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}:is(.ac-fr,.ac-it,.ac-cr)>p{flex:1;min-width:0;overflow-wrap:anywhere}
.price{display:flex;align-items:center;gap:8px}.price .k-fd{width:120px}
a:not(.k-btn){color:var(--rx-text-strong);font-weight:600;text-decoration:none}a:not(.k-btn):hover{text-decoration:underline}
#ac-picker{max-height:320px;overflow-y:auto;scrollbar-width:thin}
@media (max-width:640px){main{padding:24px 16px 48px}.ac-row{height:auto;min-height:44px;flex-wrap:wrap;gap:0 12px}.ac-row>time{flex-basis:100%}.ac-it{flex-wrap:wrap}}`;
ownPage();
const host = h("div");
document.body.append(host);
const root = mount(host, { css: CSS }), life = { signal: root.signal };
const KEYS = Object.values(K);

let who: Omit<Awaited<ReturnType<typeof accountsWithData>>, "later"> = { ids: [], names: {}, signedIn: undefined }, viewing: number | null = null, picked = false, looked = 0, tries = 0, newest = 0;
let data: Data | null = null, panel: Panel | null = null, turn = new AbortController();
const bar = h("div"), state = h("p", { id: "ac-state", class: "muted" }), view = h("div");
const main = h("main", null, pageHead("Activity", "Kept on this device only. Nothing is uploaded.", button({ label: "Notification settings", kind: "quiet", href: "options.html#g-Notifications" }).el), bar, state, view);

let topKey = "";
function top(): void {
  const key = JSON.stringify([!looked, who, viewing, hides("ownName")]);
  if (key !== topKey) { // else an open picker and the focus stay
    topKey = key;
    bar.replaceChildren(accountBar({ select, badge }, { ...who, signedIn: looked ? who.signedIn : undefined, viewing, what: "activity", onPick: (id) => { picked = true; void show(id); } }));
    dispatchEvent(new Event("resize")); // a list of names that is still open closes: its button is gone
  }
  const on = (v: unknown) => (v ? "On" : "Off");
  state.textContent = [`Friend activity alerts: ${on(setting("notify.friends"))}`, `Trade alerts: ${on(setting("notify.trades"))}`, `Item price and stock alerts: ${on(setting("notify.items"))}`,
    `Mute alerts on a schedule: ${setting("notify.quiet") ? `${setting("notify.quietFrom")}:00 to ${setting("notify.quietTo")}:00` : "Off"}`].join(" · ");
}
const parse = (uid: number, v: Record<string, unknown>, all: unknown, names = namesOf(all)): Data => ({ uid, log: logOf(v[K.log]).map((r) => r.n ? r : { ...r, ...names[r.id] }), // a name that came later
  alerts: alertsOf(v[K.alerts], Date.now()), friends: idsOf(v[K.friends]), pins: idsOf(v[K.pins]), items: itemsOf(v[K.items]), creators: creatorsOf(v[K.creators]), names });

async function show(uid: number | null): Promise<void> {
  turn.abort();
  const mine = turn = new AbortController(), { signal } = mine;
  viewing = uid; data = null; panel = null;
  top(); view.replaceChildren(skeleton("text", { count: 8, height: 44 })); // never the lists of the account before under the new name
  if (uid === null) { view.replaceChildren(emptyState({ title: "No activity saved", ...(who.signedIn === null ? { text: "Log in to Roblox in this browser to start." } : {}) })); return; }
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
    if (!signal.aborted) view.replaceChildren(failed("Couldn't read the saved activity. Nothing was changed.", null, () => void show(uid)));
    return;
  }
  let inside = new AbortController();
  signal.addEventListener("abort", () => inside.abort(), { once: true });
  type Tab = keyof typeof PANELS;
  const env = (): Env => ({ uid, mine: uid === who.signedIn, who: () => setting("streamer.preset") === "off" ? personLabel(uid, who.names) : "this account", signal: inside.signal, data: () => data! });
  const pages = tabs<Tab>({ label: "Activity", value: (location.hash.slice(1) in PANELS ? location.hash.slice(1) : "log") as Tab, tabs: [{ value: "log", label: "Friend activity" }, { value: "alerts", label: "Item alerts" }, { value: "friends", label: "Friends" }, { value: "items", label: "Items" }, { value: "creators", label: "Creators" }],
    panel(t) { inside.abort(); inside = new AbortController(); if (location.hash.slice(1) !== t && (t !== "log" || location.hash)) history.replaceState(null, "", `#${t}`); return (panel = PANELS[t](env())).el; } });
  view.replaceChildren(pages.el);
}

async function people(): Promise<void> {
  looked = Date.now();
  const mine = ++newest, now = await accountsWithData(life, "rx.nt.");
  if (mine !== newest) return; // asked before the user came back once more: maybe the account before
  const before = who.signedIn, me = now.signedIn === undefined ? before : now.signedIn;
  who = { ...now, signedIn: me, ids: me && !now.ids.includes(me) ? [...now.ids, me] : now.ids };
  // Roblox did not say who is signed in: the lists on screen stay, and the line above them says so. Asked once more, then whenever the user comes back
  if (now.signedIn !== undefined) tries = 0;
  else { looked = 0; if (!tries++) setTimeout(() => { if (!document.hidden) void people().catch(() => {}); }, 15_000); }
  bar.style.visibility = "";
  if (who.signedIn) await adoptOld(who.signedIn).catch(() => {}); // the old lists stay where they are and are tried again next time
  const next = (picked || !who.signedIn) && viewing !== null && who.ids.includes(viewing) ? viewing : who.signedIn ?? who.ids[0] ?? null;
  // the lists are only drawn again when they are another account's, or may now be changed: a search or a price may be half typed
  if (next !== viewing || (next === before) !== (next === who.signedIn) || !data) await show(next); else top();
  void now.later.then((names) => { if (mine !== newest) return; who = { ...who, names }; if (!bar.querySelector("[aria-expanded=true]")) top(); });
}
settingsReady().then(async () => {
  maskOwnPage();
  // streamer mode: names already written into the lists, the picker or an open question go too. Items and creators hold no names of people, and maybe a price that is being typed
  watchSettings((changed) => { if (!/^#(items|creators)$/.test(location.hash) && (changed("streamer.preset") || changed("streamer.p.ownName") || changed("streamer.p.friends"))) void show(viewing); else { top(); panel?.sync(); } });
  root.box.append(main);
  // the page stands before Roblox says who is signed in; the account line only keeps its place, or it would say "not logged in"
  bar.style.visibility = "hidden"; top(); view.replaceChildren(skeleton("text", { count: 8, height: 44 }));
  await people();
}).catch(() => { root.box.replaceChildren(failed("Couldn't load activity. Nothing was changed.", null, () => location.reload())); });
// the account may have been switched in another tab: look again when this one is shown, at most every five seconds
back(() => { void people().catch(() => {}); return true; }, undefined, 5_000);
