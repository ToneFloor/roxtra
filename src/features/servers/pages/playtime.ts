// The Playtime page: totals, the last year, top games, recent sessions, export and delete. The minutes are only on this computer.
// Asked at Roblox: who is signed in, names of accounts with data, names and icons of the games on screen.
// While it is open only numbers and rows change. Menus, tabs and the focus stay.
import { h, hides, setting, settingsReady, watchSettings } from "../../../core";
import { again, back } from "../../../core/again";
import { date, dateTime, download, many } from "../../../core/format";
import { experience, person, thumb } from "../../../core/lookups";
import { freshViewer } from "../../../core/net";
import { readKeys, update, unscoped, watchKeys } from "../../../core/store";
import { saveSettings } from "../../../core/settings/save";
import { button, iconButton, mask, mount } from "../../../ui";
import { openMenu, select } from "../../../ui/float.shared";
import { badge, emptyState, failed, reorder, rollingNumber, segments, skeleton, swap, tabs } from "../../../ui/flow.shared";
import { toggle } from "../../../ui/forms.shared";
import { iClock, iDownload, iMore, iTrash } from "../../../ui/icons";
import { ownPage } from "../../../ui/own-page";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { maskOwnPage } from "../../look/public";
import { accountBar, pageHead, personLabel, type Person } from "../../settings-ui/public";
import { buildGrid, dayKey, dayTotals, formatDuration, K_META, K_NAMES, K_PREFIX, namesIn, OTHER, playedDays, playtimeKeys, topGames, totalInWindow, UNKNOWN, type Session } from "../playtime/model";
import { adoptPlaytime, allKeys, deletePlaytime, readMeta, readPlaytime, type Kept } from "../playtime/store";

type Name = { n: string; rp: number };
const CSS = `
.rx{min-height:100vh;background:var(--rx-surface-0)}
.pg{display:grid;gap:32px;max-width:900px;margin:0 auto;padding:32px 24px 64px}.pg>:empty{display:none}
.who{display:grid;gap:16px}.pg[aria-busy] :is(.who,.stats b,#pt-heat [role=status]){visibility:hidden}[data-old] :is(.stats b,.pt-grid,.rows,.k-em,#pt-heat [role=status]){visibility:hidden}
.state{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:16px;border-radius:var(--rx-r3);background:var(--rx-surface-1);box-shadow:inset 0 0 0 1px var(--rx-line)}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}.stats b{display:block;font-size:24px;line-height:32px;color:var(--rx-text-strong)}
.part{display:grid;gap:12px;min-width:0}.head{display:flex;align-items:baseline;justify-content:space-between;gap:16px;flex-wrap:wrap}
.wrap{overflow-x:auto;scrollbar-width:thin;padding:4px;margin:-4px}.year{min-width:740px;border-radius:var(--rx-r1);outline-offset:4px}
.months,.pt-grid{display:grid;grid-template-columns:repeat(53,minmax(0,1fr));gap:3px}.months{height:20px;font-size:12px;color:var(--rx-text-muted)}.months>span{grid-row:1;white-space:nowrap}
.pt-grid{grid-template-rows:repeat(7,auto);grid-auto-flow:column}
.pt-c{aspect-ratio:1;border-radius:3px;background:var(--rx-surface-3)}.pt-c.e{visibility:hidden}
.l1{background:color-mix(in srgb,var(--rx-emph) 20%,var(--rx-surface-1))}.l2{background:color-mix(in srgb,var(--rx-emph) 45%,var(--rx-surface-1))}.l3{background:color-mix(in srgb,var(--rx-emph) 70%,var(--rx-surface-1))}.l4{background:var(--rx-emph)}
.pt-c[data-at]{box-shadow:0 0 0 2px var(--rx-surface-0),0 0 0 4px var(--rx-text-strong)}
.leg{display:flex;align-items:center;gap:4px}.leg>.pt-c{width:12px}.leg>:first-child{margin-right:4px}.leg>:last-child{margin-left:4px}
.rows{position:relative;display:grid;gap:4px}.rows>li{display:grid;align-items:center;gap:16px;min-height:60px}
.pt-game{grid-template-columns:44px minmax(0,1fr) auto}.pt-rec{grid-template-columns:minmax(0,1fr) auto auto}.rows>.pt-rec{min-height:44px}
.pic{width:44px;height:44px;border-radius:var(--rx-r2);background:var(--rx-surface-3);overflow:hidden}.pic>img{display:block;width:100%;height:100%;object-fit:cover}.rows .d{min-width:72px;text-align:end}
.rows a{color:var(--rx-text-strong);text-decoration:none}.rows a:hover{text-decoration:underline}[data-hide] .rows a{pointer-events:none}.rows b,.rows a{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.bar{height:4px;margin-top:8px;border-radius:var(--rx-pill);background:var(--rx-surface-3);overflow:hidden}.bar>i{display:block;height:100%;border-radius:inherit;background:var(--rx-emph);transform-origin:0 50%;transition:scale var(--rx-dur-3) var(--rx-ease)}
@container rx (max-width:640px){.stats{grid-template-columns:repeat(2,1fr)}.pg{padding:24px 16px 48px}}`;
const STATE: Record<string, string> = { playing: "You are in a game right now.", idle: "You are not in a game.", loggedout: "Not logged in to Roblox in this browser. Trying again in a few minutes.", ratelimited: "Roblox is limiting requests. Waiting.", error: "The last check failed. Waiting before the next one." };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], NAMES_CAP = 1000, SESSIONS = 15;

ownPage();
const host = h("div");
document.body.append(host);
const root = mount(host, { css: CSS }), life = { signal: root.signal }, noon = (day: string) => new Date(`${day}T12:00:00`);

const broken = h("div");
let kept: Kept = { days: {}, recent: [], games: {} }, keptOf: number | null = null, me: number | null | undefined, viewing: number | null = null, picked = false, users: number[] = [], people: Record<string, Person> = {};
let names: Record<string, Name> = {}, range: "7" | "30" | "365" = "30", readable = true;
const icons = new Map<string, string | null>(), asked = new Set<string>(); // each game is looked up once per page

// ── the parts that stay ──
const who = h("div", { class: "who" });
const track = toggle({ label: "Record what I play", checked: false, onChange: (on) => saveSettings({ "playtime.track": on }).catch((e) => { toast({ text: "Couldn't save the setting. Nothing was changed.", kind: "bad" }); throw e; }) });
track.el.id = "pt-toggle";
const stateTitle = h("b"), stateText = h("div", { class: "muted small", role: "status" });
const STATS = [["Today", 1], ["7 days", 7], ["30 days", 30], ["1 year", 365]] as const;
const stats = STATS.map(([label, n]) => { const roll = rollingNumber(0, formatDuration); return { n, roll, el: h("div", { class: "pt-stat" }, mask(h("b", { class: "num" }, roll.el), "roxtra"), h("span", { class: "muted small" }, label)) }; });
const months = h("div", { class: "months", "aria-hidden": "true" }), grid = h("div", { class: "pt-grid" }), readout = mask(h("span", { class: "muted small num", role: "status" }), "roxtra");
const year = h("div", { class: "year", tabindex: "0", role: "group", "aria-label": "Playtime per day, last year. Use the arrow keys." }, months, grid);
const top = h("ul", { class: "rows", id: "pt-top" }), topNone = h("div"), topWait = skeleton("box", { count: 5, height: 60 }), recent = h("ul", { class: "rows", id: "pt-recent" }), recentNone = h("div");
const more = iconButton({ icon: iMore, label: "Export or delete", onPress() { openMenu(more.el, { label: "Playtime data", items: [
  { label: "Export as a file", icon: iDownload, disabled: viewing === null || !readable, onPress: exportAll }, "line", { label: "Delete this account's playtime", icon: iTrash, danger: true, disabled: viewing === null, onPress: () => void remove() }] }); } });
more.el.id = "pt-more";
const rangePick = segments({ label: "Time", value: range, choices: [{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "365", label: "1 year" }], onChange(v) { range = v; if (!topWait.isConnected) drawTop(); } }); // before the first read there is nothing to say
const topPanel = h("div", { class: "part" }, h("div", null, rangePick.el), mask(h("div", null, topWait, top, topNone), "roxtra")), recentPanel = mask(h("div", null, recent, recentNone), "roxtra");
const lists = tabs({ label: "Games", value: "top", tabs: [{ value: "top", label: "Top games" }, { value: "recent", label: "Recent sessions" }], panel(v) { if (v === "recent") void lookup(sessions().map((s) => s.u)); return v === "top" ? topPanel : recentPanel; } });

// ── drawing: numbers and rows in place ──
const nameOf = (u: string): string => u === OTHER ? "Other games" : u === UNKNOWN ? "Unknown game" : names[u]?.n ?? `Game ${u}`;
type Row = { el: HTMLElement; draw(): void };
const topRows = new Map<string, Row & { minutes: number; max: number }>(), recentRows = new Map<string, Row & { minutes: number }>();
const link = (u: string, rp: number) => rp ? h("a", { href: `https://www.roblox.com/games/${rp}`, target: "_blank", rel: "noreferrer" }, nameOf(u)) : h("b", null, nameOf(u));
/** Rows by key: kept ones only change, new ones enter, the order glides. */
function rows<T, R extends Row>(list: HTMLElement, have: Map<string, R>, items: readonly T[], key: (t: T) => string, make: (t: T) => R, change?: (r: R, t: T) => void): void {
  void reorder(list, () => {
    const keep = new Set(items.map(key));
    for (const [k, r] of have) if (!keep.has(k)) { have.delete(k); r.el.remove(); }
    for (const t of items) { let r = have.get(key(t)); if (!r) have.set(key(t), r = make(t)); change?.(r, t); r.draw(); list.append(r.el); }
  });
}
function drawTop(): void {
  const list = topGames(kept.days, dayKey(Date.now()), Number(range), 10), max = list[0]?.minutes || 1;
  rows(top, topRows, list, (t) => t.u, ({ u }) => {
    const pic = h("span", { class: "pic" }), title = h("span"), bar = h("i"), time = rollingNumber(0, formatDuration);
    const row = { minutes: 0, max: 1, el: h("li", { class: "pt-game", "data-u": u }, pic, h("div", null, title, h("div", { class: "bar" }, bar)), h("b", { class: "num d" }, time.el)), draw() {
      const src = icons.get(u); if (src && !pic.firstChild) { const img = h("img", { alt: "", src }); img.onerror = () => img.remove(); pic.append(img); }
      title.replaceChildren(link(u, names[u]?.rp || kept.games[u]?.rp || 0)); bar.style.scale = `${Math.max(0.02, row.minutes / row.max)} 1`; time.set({ value: row.minutes });
    } };
    return row;
  }, (r, t) => { r.minutes = t.minutes; r.max = max; });
  if (!list.length !== !!topNone.firstChild) topNone.replaceChildren(...(list.length ? [] : [emptyState({ icon: iClock, title: "No play recorded in this time" })]));
  void lookup(list.map((t) => t.u));
}
const sessions = () => kept.recent.slice(-SESSIONS).reverse();
function drawRecent(): void {
  const list = sessions(), key = (s: Session) => `${s.u}:${s.s}`;
  rows(recent, recentRows, list, key, (s) => {
    const title = h("span"), long = h("b", { class: "num" });
    const row = { minutes: 0, el: h("li", { class: "pt-rec" }, title, h("span", { class: "muted small num" }, dateTime(s.s)), long), draw() { title.replaceChildren(link(s.u, s.rp || names[s.u]?.rp || 0)); long.textContent = formatDuration(row.minutes); } };
    return row;
  }, (r, s) => { r.minutes = s.n; }); // the one you play now grows
  if (!list.length !== !!recentNone.firstChild) recentNone.replaceChildren(...(list.length ? [] : [emptyState({ icon: iClock, title: "No sessions in the last 7 days" })]));
  if (recent.isConnected) void lookup(list.map((s) => s.u));
}
let cells: HTMLElement[] = [], drawnDay = "", at = -1, yearLine = "";
function drawYear(): void {
  const today = dayKey(Date.now()), g = buildGrid(today, dayTotals(kept.days)), flat = g.cols.flat();
  if (drawnDay !== today) {
    drawnDay = today; at = -1; cells = flat.map((c) => h("div", { class: "pt-c e", "data-day": c?.day ?? null })); grid.replaceChildren(...cells);
    // a month that starts in the last column, or right beside the next one, has no room for its name
    months.replaceChildren(...g.monthLabels.filter((m, i) => m.col < 52 && (g.monthLabels[i + 1]?.col ?? 99) - m.col > 1).map((m) => h("span", { style: { gridColumn: String(m.col + 1) } }, MONTHS[m.month]!)));
  }
  flat.forEach((c, i) => { if (c) { cells[i]!.className = `pt-c l${c.level}`; cells[i]!.dataset["min"] = String(c.minutes); } });
  const n = playedDays(kept.days, today, 365);
  yearLine = n ? `Played on ${many(n, "day")}` : "No play recorded yet";
  point(at);
}
/** The day under the pointer or the arrow keys, in words. */
function point(i: number): void {
  const c = cells[i];
  if (cells[at] !== c) cells[at]?.removeAttribute("data-at");
  const on = c?.dataset["day"] ? c : null;
  at = on ? i : -1;
  const text = on ? `${date(noon(on.dataset["day"]!))}: ${Number(on.dataset["min"]) ? formatDuration(Number(on.dataset["min"])) : "no play"}` : yearLine;
  on?.setAttribute("data-at", "");
  if (readout.textContent !== text) readout.textContent = text;
}
const lastDay = () => cells.filter((c) => c.dataset["day"]).length - 1;
grid.addEventListener("pointerover", (e) => point(cells.indexOf(e.target as HTMLElement)));
grid.addEventListener("pointerleave", () => point(-1));
year.addEventListener("blur", () => point(-1));
year.addEventListener("focus", () => { if (at < 0 && year.matches(":focus-visible")) point(lastDay()); });
year.addEventListener("keydown", (e) => {
  const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key], last = lastDay();
  const to = e.key === "Home" ? 0 : e.key === "End" ? last : step ? Math.max(0, Math.min(last, (at < 0 ? last : at) + step)) : -1;
  if (to < 0) return;
  e.preventDefault(); point(to); cells[to]!.scrollIntoView({ block: "nearest", inline: "nearest" });
});

function draw(): void {
  const today = dayKey(Date.now());
  for (const s of stats) s.roll.set({ value: totalInWindow(kept.days, today, s.n) });
  drawYear(); drawTop(); drawRecent();
}
async function drawState(): Promise<void> {
  const on = setting("playtime.track"), m = await readMeta().catch(() => ({} as Awaited<ReturnType<typeof readMeta>>));
  track.set({ checked: on }); stateTitle.textContent = on ? "Tracking is on" : "Tracking is off";
  stateText.textContent = !on ? "Turn it on to record what you play. ROXTRA then asks Roblox once a minute if you are in a game."
    : `${STATE[m.status ?? ""] ?? "Waiting for the first check, once a minute."}${m.statusAt ? ` Last check: ${dateTime(m.statusAt)}.` : ""}`;
}
let whoKey = "";
function drawWho(): void {
  const key = JSON.stringify([!looked, String(me), viewing, users, people, hides("ownName")]);
  if (key === whoKey) return; // nothing new: an open picker and the focus stay
  whoKey = key;
  const bar = accountBar({ select, badge }, { signedIn: looked ? me : undefined, viewing, ids: users, names: people, what: "playtime", onPick(id) { viewing = id; picked = true; drawWho(); void load(); } });
  who.replaceChildren(bar);
  dispatchEvent(new Event("resize")); // a list of names that is still open closes: its button is gone
}

// ── reading ──
let stopWatch = () => {}, turn = 0, last: number | null = null, question = new AbortController(); // question: Delete, open for the account on screen
async function load(): Promise<void> {
  const mine = ++turn, uid = viewing, today = dayKey(Date.now());
  if (uid !== last) { last = uid; question.abort(); broken.replaceChildren(); }
  const old = uid !== keptOf || !readable; // what is on screen is another account's until this one is read, also on the way back from one that failed
  if (old) readable = false;
  root.box.toggleAttribute("data-old", old);
  stopWatch(); stopWatch = () => {};
  if (uid) stopWatch = watchKeys(playtimeKeys(today, uid), () => { if (!waiting) waiting = setTimeout(() => { waiting = undefined; void load(); }, 300); });
  try {
    const got = uid ? await readPlaytime(uid, today) : { days: {}, recent: [], games: {} }, n = (await readKeys([K_NAMES]))[K_NAMES];
    if (mine !== turn) return; // another account was picked meanwhile
    if (old) { topRows.clear(); recentRows.clear(); top.replaceChildren(); recent.replaceChildren(); } // at once: a row that leaves would fade out in sight
    kept = got; keptOf = uid; readable = true; root.box.removeAttribute("data-old"); broken.replaceChildren();
    names = { ...(n && typeof n === "object" ? n as Record<string, Name> : {}), ...names };
  } catch { if (mine !== turn) return; readable = false; broken.replaceChildren(failed("Couldn't read the saved playtime. Nothing was changed.", null, () => void load())); return; }
  draw();
}
let waiting: ReturnType<typeof setTimeout> | undefined;
async function lookup(ids: readonly string[]): Promise<void> {
  const fresh = ids.filter((u) => /^\d{1,15}$/.test(u) && u !== UNKNOWN && !asked.has(u));
  if (!fresh.length) return;
  fresh.forEach((u) => asked.add(u));
  for (const u of fresh) void again(life, "playtime", async () => { icons.set(u, await thumb(life, "games/icons", Number(u), "128x128")); topRows.get(u)?.draw(); }); // no name waits for a picture
  await again(life, "playtime", async () => {
    const found: Record<string, Name> = {};
    const got = await Promise.allSettled(fresh.map((u) => names[u] ? null : experience(life, Number(u)).then((g) => { const n = g?.["name"], rp = Number(g?.["rootPlaceId"]); if (typeof n === "string" && n) found[u] = { n: n.slice(0, 100), rp: Number.isSafeInteger(rp) ? rp : 0 }; })));
    names = { ...names, ...found };
    for (const r of [...topRows.values(), ...recentRows.values()]) r.draw();
    if (Object.keys(found).length) await update([K_NAMES], (have) => ({ [K_NAMES]: Object.fromEntries(Object.entries({ ...(have[K_NAMES] as object | undefined), ...found }).slice(-NAMES_CAP)) })).catch(() => {});
    for (const g of got) if (g.status === "rejected") throw g.reason;
  });
}
let looked = 0, tries = 0, newest = 0; // looked 0: Roblox has not said who is signed in
async function loadPeople(): Promise<void> {
  looked = Date.now();
  const mine = ++newest, now = await freshViewer(life, true).catch(() => undefined);
  if (mine !== newest) return; // asked before the user came back once more: maybe the account before
  if (now !== undefined) { me = now; tries = 0; } else { looked = 0; if (!tries++) setTimeout(() => { if (!document.hidden) void loadPeople().then(load); }, 15_000); } // no answer: once more, then whenever the user comes back
  if (now) await adoptPlaytime(now, Date.now()).catch(() => {});
  const all = (await allKeys().catch(() => [])).flatMap((k) => { const s = unscoped(k); return s && s.key.startsWith(K_PREFIX) ? [s.uid] : []; });
  // no answer: the account on screen stays
  users = [...new Set([me, now === undefined ? viewing : null, ...all].filter((id) => !!id) as number[])].sort((a, b) => Number(b === me) - Number(a === me) || a - b);
  if ((now && !picked) || viewing === null || !users.includes(viewing)) { viewing = me ?? users[0] ?? null; picked = false; }
  drawWho();
  void Promise.all(users.map((id) => person(life, id).then((p) => { if (p) people = { ...people, [id]: { n: p.displayName, u: p.name } }; }, () => {}))).then(() => { if (!who.querySelector("[aria-expanded=true]")) drawWho(); });
}

// ── export and delete ──
function exportAll(): void {
  if (!readable || keptOf !== viewing) return; // the menu was open while another account came on screen
  download("roxtra-playtime.json", JSON.stringify({ format: "roxtra-playtime", version: 1, exportedAt: new Date().toISOString(), userId: keptOf, days: kept.days, recent: kept.recent, games: kept.games, names: namesIn(kept, names) }, null, 2), "application/json");
  toast({ text: "Exported", kind: "good" });
}
async function remove(): Promise<void> {
  const uid = viewing;
  if (uid === null) return;
  const { signal } = question = new AbortController(); // another account comes on screen: the question about this one goes
  if (!await confirm({ signal, title: "Delete playtime?", confirm: "Delete", danger: true, body: h("p", null, "All recorded playtime of ", hides("ownName") ? "this account" : mask(h("span", null, personLabel(uid, people)), "ownName"), " on this device. Other accounts are not touched. This can't be undone.") })) return;
  try { await deletePlaytime(uid); toast({ text: "Deleted", kind: "good" }); } catch { toast({ text: "Couldn't delete it. Your playtime is still here.", kind: "bad" }); }
  await load();
}

async function start(): Promise<void> {
  await settingsReady();
  maskOwnPage();
  const { box } = root, shell = h("main", { class: "pg", "aria-busy": "true" });
  shell.append(pageHead("Playtime", "Recorded on this device only. Nothing is uploaded.", button({ label: "Settings", href: "options.html#games/playtime-and-spending", kind: "quiet" }).el, more.el),
    who, broken, h("section", { class: "state", id: "pt-status" }, h("div", null, stateTitle, stateText), track.el),
    h("section", { class: "stats", id: "pt-stats", "aria-label": "Totals" }, stats.map((s) => s.el)),
    h("section", { class: "part", id: "pt-heat" }, h("div", { class: "head" }, h("h2", null, "Last year"), readout), mask(h("div", { class: "wrap" }, year), "roxtra"),
      h("div", { class: "leg muted small", "aria-hidden": "true" }, h("span", null, "Less"), [0, 1, 2, 3, 4].map((l) => h("div", { class: `pt-c l${l}` })), h("span", null, "More"))),
    h("section", null, lists.el));
  // a blurred game link would still show its address in the corner of the browser
  const links = () => { shell.toggleAttribute("data-hide", hides("roxtra")); };
  links();
  // before the first read: streamer mode may be switched on while the page loads
  watchSettings((changed) => { links(); if (changed("playtime.track") || changed("ui.dateFormat")) void drawState(); if (changed("ui.dateFormat")) draw();
    // the names are words in the picker, not blurred
    if (changed("streamer.preset") || changed("streamer.p.ownName")) drawWho(); });
  // the page stands before Roblox says who is signed in: what is not known yet keeps its place, unseen
  await drawState(); drawWho(); drawYear();
  void swap(box, shell, { from: "fade" });
  const wrap = year.parentElement!; wrap.scrollLeft = wrap.scrollWidth; // today is at the right
  await loadPeople(); await load();
  topWait.remove(); shell.removeAttribute("aria-busy");
  watchKeys([K_META], () => void drawState());
  // another account may have been switched to in another tab
  back(() => { void loadPeople().then(load); return true; }, undefined, 5_000);
}
void start().catch(() => { root.box.append(emptyState({ icon: iClock, title: "The Playtime page couldn't start", text: "Reload the page to try again." })); });
