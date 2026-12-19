// Activity page: the local friend activity log (search, delete all), the friends being watched, the watched items and the watched creators (new releases).
// Local data only. The log, the watched friends and the watched items are stored per Roblox account: the bar at the top says
// whose they are and lets you look at another saved account's. Network use: who is signed in (one call), public names of the
// other accounts, and the "Choose friends" button, which reads the signed-in account's friends list when you click it.
import { h, injectStyle } from "../shared/dom";
import { loadSettings, type Settings } from "../shared/settingsCore";
import {
  K_ALERTS, K_CREATORS, K_EXTRA, K_ITEMS, K_LOG, K_NAMES, K_PINS, K_PREFIX, MAX_CREATORS, MAX_ITEMS, MAX_WATCH_FRIENDS, addCreator, cleanCreators, cleanWatches, itemAlerts, mergeNames, migrateNotify, nameOf, parseCreatorInput, removeCreator, removeWatch, searchLog, watchList,
  type Creator, type CreatorType, type ItemAlert, type LogRow, type Names, type Watch,
} from "../shared/notify";
import { namesFor, signedInUser, usersWithData, viewerBar, type Who } from "../shared/userPicker";
import { baseOf, nameLabel, readScoped, removeScoped, writeScoped, type PersonName } from "../shared/userScope";
import { G_FRIENDS, migrateGroup } from "../shared/userStores";

type Data = { uid: number | null; alerts: ItemAlert[]; log: LogRow[]; names: Names; pins: number[]; chosen: number[]; items: Watch[]; creators: Creator[]; s: Settings };

const root = document.getElementById("root")!;
const toastEl = document.getElementById("toast")!;
let toastT = 0;
const toast = (m: string) => { toastEl.textContent = m; toastEl.classList.add("on"); clearTimeout(toastT); toastT = window.setTimeout(() => toastEl.classList.remove("on"), 1600); };

let data: Data = { uid: null, alerts: [], log: [], names: {}, pins: [], chosen: [], items: [], creators: [], s: {} };
let query = "";
let me: Who | null = null;          // the account signed in to Roblox in this browser (null = logged out)
let viewing: number | null = null;  // whose data the page shows
let pickedByUser = false;           // the user chose an account: stop following the signed-in one
let users: number[] = [];
let people: Record<string, PersonName> = {};
const area = () => chrome.storage.local;
let picker: { id: number; n: string; u: string }[] | null = null; // friends list, only after the button was clicked
let pickerQuery = "";
let pickerMsg = "";
let creatorType: CreatorType = "User"; // what a bare id typed in the creators box means
let creatorMsg = "";

injectStyle("rx-act-style", `
.ac-sec{background:var(--card);border:1px solid var(--line);border-radius:14px;margin-top:16px;padding:16px 18px}
.ac-sec>h2{margin:0 0 12px;font-size:13px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut)}
.ac-top{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:10px}
.ac-top input[type=search],.ac-top input[type=text]{flex:1;min-width:180px;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:7px 10px;font:inherit}
.ac-state{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}
.ac-state div{padding:8px 0;border-top:1px solid var(--line)}.ac-state b{display:block}.ac-state span{color:var(--mut);font-size:12.5px}
.ac-row{display:grid;grid-template-columns:150px 1fr;gap:12px;padding:7px 0;border-top:1px solid var(--line);font-size:13.5px}
.ac-row:first-of-type{border-top:0}.ac-row .w{color:var(--mut)}
.ac-row a{color:var(--fg);font-weight:600;text-decoration:none}.ac-row a:hover{color:var(--acc)}
.ac-empty{color:var(--mut);padding:6px 0}
.ac-fr{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:6px 0;border-top:1px solid var(--line)}
.ac-fr:first-of-type{border-top:0}.ac-fr .tag{color:var(--mut);font-size:12px;margin-left:6px}
.ac-it{display:grid;grid-template-columns:1fr auto auto auto;gap:10px;align-items:center;padding:7px 0;border-top:1px solid var(--line)}
.ac-it:first-of-type{border-top:0}.ac-it a{color:var(--fg);font-weight:600;text-decoration:none}.ac-it a:hover{color:var(--acc)}
.ac-it input{width:100px;background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:8px;padding:5px 8px;font:inherit}
.ac-cr{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:6px 0;border-top:1px solid var(--line)}
.ac-cr:first-of-type{border-top:0}.ac-cr a{color:var(--fg);font-weight:600;text-decoration:none}.ac-cr a:hover{color:var(--acc)}.ac-cr .tag{color:var(--mut);font-size:12px;margin-left:6px}
.ac-pick{max-height:300px;overflow:auto;margin-top:8px}
.ac-note{color:var(--mut);font-size:12.5px;margin-top:6px}
`);

// ── loading ──────────────────────────────────────────────────────────────────
/** Who is signed in, which accounts have data, and whose data to show (follows the signed-in account until the user picks one). */
async function loadPeople() {
  me = await signedInUser();
  if (me) { await migrateNotify(area(), me.id); await migrateGroup(area(), G_FRIENDS, me.id); } // legacy unscoped data goes to the signed-in account, once
  users = await usersWithData(area(), [K_PREFIX], me?.id ?? null);
  if (!pickedByUser || viewing === null || !users.includes(viewing)) viewing = me?.id ?? users[0] ?? null;
  people = await namesFor(area(), users, me);
}

async function load() {
  const uid = viewing;
  const [mine, shared, s] = await Promise.all([readScoped(area(), uid, [K_ALERTS, K_LOG, K_EXTRA, K_ITEMS, K_CREATORS, K_PINS]), area().get([K_NAMES]), loadSettings()]);
  if (uid !== viewing) return;
  const ids = (v: unknown) => watchList(v, [], false, 1000);
  const got = mine ?? {};
  data = {
    uid, alerts: itemAlerts(got[K_ALERTS], Date.now()),
    log: Array.isArray(got[K_LOG]) ? (got[K_LOG] as LogRow[]) : [], names: (shared[K_NAMES] as Names) ?? {},
    pins: ids(got[K_PINS]), chosen: ids(got[K_EXTRA]), items: cleanWatches(got[K_ITEMS]), creators: cleanCreators(got[K_CREATORS]), s,
  };
}

// ── rendering ────────────────────────────────────────────────────────────────
const when = (t: number) => new Date(t).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const on = (v: unknown) => (v === true ? "On" : "Off");
const itemUrl = (w: Pick<Watch, "type" | "id">) => `https://www.roblox.com/${w.type === "Bundle" ? "bundles" : "catalog"}/${w.id}`;

function stateSec() {
  const s = data.s;
  const cell = (label: string, v: string, sub: string) => h("div", null, h("b", null, `${label}: ${v}`), h("span", null, sub));
  return h("section", { class: "ac-sec", id: "ac-state" }, h("h2", null, "Notifications"),
    h("div", { class: "ac-state" },
      cell("Friend activity", on(s["notify.friends"]), s["notify.friends"] === true ? "Rides on the once-a-minute presence check." : "Turn on in the Notifications settings."),
      cell("Trades", on(s["notify.trades"]), "Checked at most every 5 minutes."),
      cell("Item notifier", on(s["notify.items"]), "One batched check per 10 minutes, plus new releases from watched creators."),
      cell("Quiet hours", on(s["notify.quiet"]), s["notify.quiet"] === true ? `${s["notify.quietFrom"]}:00 to ${s["notify.quietTo"]}:00` : "Pop-ups any time.")));
}

function watchedFriendsSec() {
  const chosen = new Set(data.chosen);
  const usePins = data.s["notify.friendsPinned"] !== false;
  const all = watchList(data.chosen, data.pins, usePins);
  const rows = all.map((id) => h("div", { class: "ac-fr", "data-id": id },
    h("span", null, nameOf(data.names, id).n, h("span", { class: "tag" }, chosen.has(id) ? "chosen" : "pinned")),
    chosen.has(id) ? h("button", { class: "ac-unchoose", onclick: async () => { await writeScoped(area(), viewing, { [K_EXTRA]: data.chosen.filter((x) => x !== id) }); toast("Removed"); } }, "Stop watching") : null));

  let pick: HTMLElement | null = null;
  if (picker) {
    const q = pickerQuery.trim().toLowerCase();
    const list = picker.filter((f) => !q || f.n.toLowerCase().includes(q) || f.u.toLowerCase().includes(q));
    pick = h("div", { class: "ac-pick", id: "ac-picker" }, list.slice(0, 300).map((f) => h("div", { class: "ac-fr", "data-id": f.id },
      h("span", null, f.n, f.u && f.u !== f.n ? h("span", { class: "tag" }, `@${f.u}`) : null),
      chosen.has(f.id) ? h("span", { class: "tag" }, "watching")
        : h("button", { class: "ac-choose", onclick: async () => {
          if (all.length >= MAX_WATCH_FRIENDS) { toast(`At most ${MAX_WATCH_FRIENDS} friends`); return; }
          const names = mergeNames(data.names, { data: [{ id: f.id, name: f.u, displayName: f.n }] });
          if (!(await writeScoped(area(), viewing, { [K_EXTRA]: [...data.chosen, f.id] }))) return;
          await area().set({ [K_NAMES]: names }); toast("Watching");
        } }, "Watch"))));
  }
  return h("section", { class: "ac-sec", id: "ac-friends" }, h("h2", null, `Watched friends (${all.length} of ${MAX_WATCH_FRIENDS})`),
    all.length ? rows : h("div", { class: "ac-empty" }, "Nobody yet. Pin friends in the Friends tools, or choose some below."),
    h("div", { class: "ac-top", style: { marginTop: "10px" } },
      h("button", { id: "ac-choose", disabled: !canEdit() || undefined, title: canEdit() ? undefined : "Sign in to Roblox as this account to choose from its friends list", onclick: () => void loadPicker() }, picker ? "Reload my friends" : "Choose friends"),
      picker ? h("input", { type: "search", id: "ac-pq", placeholder: "Search my friends", value: pickerQuery, oninput: (e: Event) => { pickerQuery = (e.target as HTMLInputElement).value; renderAll(true); } }) : null),
    pickerMsg ? h("div", { class: "ac-note", id: "ac-pmsg" }, pickerMsg) : null, pick);
}

function logSec() {
  const rows = searchLog(data.log, query);
  return h("section", { class: "ac-sec", id: "ac-log" }, h("h2", null, `Friend activity log (${data.log.length})`),
    h("div", { class: "ac-top" },
      h("input", { type: "search", id: "ac-search", placeholder: "Search by friend or game", value: query, oninput: (e: Event) => { query = (e.target as HTMLInputElement).value; renderAll(true); } }),
      h("button", { id: "ac-delete", class: "danger", onclick: deleteAll }, "Delete all")),
    rows.length ? rows.slice(0, 200).map((r) => h("div", { class: "ac-row" },
      h("span", { class: "w" }, when(r.t)),
      h("span", null, h("b", null, r.n || `User ${r.id}`), r.k === "game"
        ? [" started ", r.rp ? h("a", { href: `https://www.roblox.com/games/${r.rp}`, target: "_blank", rel: "noreferrer" }, r.g || "a game") : (r.g || "a game")]
        : " came online"))) : h("div", { class: "ac-empty" }, data.log.length ? "No matches." : "Nothing logged yet. Events appear here when friend notifications are on."));
}

function alertSec() {
  const uid = viewing;
  if (!uid || !data.alerts.length) return null;
  const clear = async () => {
    if (uid !== viewing || !confirm(`Clear item alerts for ${nameLabel(uid, people)} on this device?`)) return;
    await removeScoped(area(), uid, [K_ALERTS]);
    await load(); renderAll();
  };
  return h("section", { class: "ac-sec", id: "ac-alerts" },
    h("h2", null, `Item alerts (${data.alerts.length})`),
    h("div", { class: "ac-top" },
      h("span", { class: "ac-note" }, "Latest 100 alerts in the last 30 days"),
      h("button", { id: "ac-clear-alerts", class: "danger", onclick: clear }, "Clear alerts")),
    data.alerts.map((a) => h("div", { class: "ac-row" }, h("span", { class: "w" }, when(a.t)),
      h("span", null, h("a", { href: itemUrl(a), target: "_blank", rel: "noreferrer" }, a.name), " · ", a.message))));
}

function itemsSec() {
  const rows = data.items.map((w) => {
    const input = h("input", { type: "number", min: "0", step: "1", placeholder: "any drop", value: w.target === null ? "" : String(w.target), "aria-label": `Target price for ${w.name}` });
    return h("div", { class: "ac-it", "data-id": w.id },
      h("a", { href: itemUrl(w), target: "_blank", rel: "noreferrer" }, w.name),
      h("label", { class: "ac-note" }, "at or below R$ ", input),
      h("button", { class: "ac-save", onclick: async () => {
        const v = input.value.trim() === "" ? null : Math.floor(Number(input.value));
        await writeScoped(area(), viewing, { [K_ITEMS]: data.items.map((x) => (x.id === w.id && x.type === w.type ? { ...x, target: v !== null && Number.isFinite(v) && v >= 0 ? v : null } : x)) }); toast("Saved");
      } }, "Save"),
      h("button", { class: "ac-remove", onclick: async () => { await writeScoped(area(), viewing, { [K_ITEMS]: removeWatch(data.items, w.id, w.type) }); toast("Removed"); } }, "Remove"));
  });
  return h("section", { class: "ac-sec", id: "ac-items" }, h("h2", null, `Watched items (${data.items.length} of ${MAX_ITEMS})`),
    rows.length ? rows : h("div", { class: "ac-empty" }, "No items yet. Open an item page and press Watch this item (needs Item notifier on in the settings)."),
    rows.length ? h("div", { class: "ac-note" }, "Leave the target empty to be told about any price drop. A target only alerts at or below that price.") : null);
}

const creatorUrl = (c: Pick<Creator, "type" | "id">) => `https://www.roblox.com/${c.type === "Group" ? "communities" : "users"}/${c.id}${c.type === "Group" ? "" : "/profile"}`;

/** The public name of a creator, or "" when it cannot be read (the id is shown then). One GET, no cookies. */
async function resolveCreatorName(c: { id: number; type: CreatorType }): Promise<string> {
  try {
    const res = await fetch(c.type === "Group" ? `https://groups.roblox.com/v1/groups/${c.id}` : `https://users.roblox.com/v1/users/${c.id}`, { credentials: "omit", signal: AbortSignal.timeout(8000) });
    if (!res.ok) return "";
    const j = await res.json() as { name?: unknown; displayName?: unknown };
    return typeof j?.name === "string" ? j.name : "";
  } catch { return ""; }
}

async function addCreatorFromInput(text: string) {
  if (viewing === null) return;
  const parsed = parseCreatorInput(text, creatorType);
  if (!parsed) { creatorMsg = "Paste a roblox.com profile or community link, or type an id."; renderAll(); return; }
  const name = await resolveCreatorName(parsed);
  const r = addCreator(data.creators, { ...parsed, name }, Date.now());
  if (!r.ok) { creatorMsg = r.reason === "dup" ? "Already watching that creator." : r.reason === "full" ? `At most ${MAX_CREATORS} creators.` : "That is not a valid id."; renderAll(); return; }
  if (!(await writeScoped(area(), viewing, { [K_CREATORS]: r.list }))) return;
  creatorMsg = ""; toast("Watching");
}

function creatorsSec() {
  const rows = data.creators.map((c) => h("div", { class: "ac-cr", "data-id": c.id },
    h("span", null, h("a", { href: creatorUrl(c), target: "_blank", rel: "noreferrer" }, c.name || `${c.type === "Group" ? "Group" : "User"} ${c.id}`), h("span", { class: "tag" }, `${c.type === "Group" ? "group" : "user"} ${c.id}`)),
    h("button", { class: "ac-cr-remove", onclick: async () => { await writeScoped(area(), viewing, { [K_CREATORS]: removeCreator(data.creators, c.id, c.type) }); toast("Removed"); } }, "Remove")));
  const input = h("input", { type: "text", id: "ac-cr-in", placeholder: "Profile or community link, or an id", "aria-label": "Creator to watch" });
  const kind = h("select", { id: "ac-cr-type", "aria-label": "What a bare id is", onchange: (e: Event) => { creatorType = (e.target as HTMLSelectElement).value === "Group" ? "Group" : "User"; } },
    h("option", { value: "User", selected: creatorType === "User" }, "User id"), h("option", { value: "Group", selected: creatorType === "Group" }, "Group id"));
  const submit = () => void addCreatorFromInput(input.value);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
  const on = data.s["notify.items"] === true && data.s["notify.newReleases"] !== false;
  return h("section", { class: "ac-sec", id: "ac-creators" }, h("h2", null, `Watched creators (${data.creators.length} of ${MAX_CREATORS})`),
    rows.length ? rows : h("div", { class: "ac-empty" }, "No creators yet. Add a user or group to be told about their new items."),
    h("div", { class: "ac-top", style: { marginTop: "10px" } }, input, kind, h("button", { id: "ac-cr-add", onclick: submit }, "Watch creator")),
    creatorMsg ? h("div", { class: "ac-note", id: "ac-cr-msg" }, creatorMsg) : null,
    h("div", { class: "ac-note" }, on ? "Checked every 10 minutes with one public catalog search per creator. The first check only notes what they already have." : "New-release alerts are off: turn on Item notifier and New releases from watched creators in the Notifications settings."));
}

/** Re-render. `keepFocus` keeps typing in a search box working across the redraw. */
function renderAll(keepFocus = false) {
  if (data.uid !== viewing) return;
  const active = keepFocus ? (document.activeElement as HTMLInputElement | null) : null;
  const id = active?.id, pos = active?.selectionStart ?? null;
  const bar = viewerBar({ signedIn: me?.id ?? null, viewing, ids: users, names: people, what: "activity", onPick: (id) => { root.replaceChildren(); viewing = id; pickedByUser = true; picker = null; pickerMsg = ""; creatorMsg = ""; void load().then(() => renderAll()); } });
  const alerts = alertSec();
  root.replaceChildren(bar, stateSec(), ...(alerts ? [alerts] : []), logSec(), watchedFriendsSec(), itemsSec(), creatorsSec());
  if (id) { const el = document.getElementById(id) as HTMLInputElement | null; if (el) { el.focus(); if (pos !== null) el.setSelectionRange(pos, pos); } }
}

// ── actions ──────────────────────────────────────────────────────────────────
async function deleteAll() {
  if (viewing === null) return;
  if (!confirm(`Delete the whole friend activity log of ${nameLabel(viewing, people)} on this device? Other accounts are not touched. This cannot be undone.`)) return;
  await removeScoped(area(), viewing, [K_LOG]);
  await load(); renderAll(); toast("Deleted");
}

/** Choosing friends needs the friends list of the account the data belongs to, which is the signed-in one. */
const canEdit = () => viewing !== null && viewing === me?.id;

/** One click = two read-only requests with your own session: who you are, then your friends list. */
async function loadPicker() {
  if (!canEdit()) return;
  pickerMsg = "Loading your friends...";
  renderAll();
  try {
    const who = await (await fetch("https://users.roblox.com/v1/users/authenticated", { credentials: "include" })).json() as { id?: number };
    if (typeof who?.id !== "number" || who.id !== viewing) throw new Error("not logged in");
    const res = await fetch(`https://friends.roblox.com/v1/users/${who.id}/friends`, { credentials: "include" });
    if (!res.ok) throw new Error("http " + res.status);
    const j = await res.json() as { data?: { id: number; name: string; displayName?: string }[] };
    picker = (j.data ?? []).filter((f) => typeof f?.id === "number").map((f) => ({ id: f.id, n: f.displayName || f.name || `User ${f.id}`, u: f.name ?? "" }))
      .sort((a, b) => a.n.toLowerCase().localeCompare(b.n.toLowerCase()));
    pickerMsg = picker.length ? "" : "Your friends list is empty.";
  } catch {
    picker = null; pickerMsg = "Could not load your friends. Are you logged in to Roblox in this browser?";
  }
  renderAll();
}

let refreshT = 0;
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== "local" || !Object.keys(ch).some((k) => k.startsWith(K_PREFIX) || baseOf(k) === K_PINS || k === "roxtra.settings")) return;
  clearTimeout(refreshT);
  refreshT = window.setTimeout(() => void load().then(() => renderAll(true)), 250);
});
// the account may have been switched in another tab: look again when this tab is shown (at most once a minute, one request)
let lastLook = Date.now();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || Date.now() - lastLook < 60_000) return;
  lastLook = Date.now();
  void loadPeople().then(load).then(() => renderAll());
});

void loadPeople().then(load).then(() => renderAll());
