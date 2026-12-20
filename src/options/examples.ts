// Previews show the signed-in account's own avatar, items and a game it played (previewData.ts, read-only, memory only).
// Anyone else is a placeholder with Roblox's blank look. Offline, logged out or with Streamer mode on, the bundled samples appear.
import { h } from "../shared/dom";
import { icon } from "../shared/icons";
import { menuShown } from "../shared/bars";
import { formatBalance, isPrecision } from "../shared/navbal";
import { shortcutLabel } from "../shared/powersearchCfg";
import { agoText } from "../shared/updatedAgo";
import { enabledParts, PART_IDS, partKey, togglePreset, type PartId } from "../shared/streamer";
import { choiceNames } from "./labels";
import { onRealData, real, short } from "./previewData";
import type { Settings } from "../shared/settings";
import type { SettingsPage } from "../shared/settingsUi";

type Rows = Parameters<SettingsPage>[0];
const names = ["Milo", "Red beanie", "Studio headphones", "Graphite hoodie", "Cargo pants", "Smile", "Right sneaker", "Left sneaker", "Trail pack"];
const local = (index: number) => chrome.runtime.getURL(`options/settings-assets/outfit-${index}.png`);
const img = (index: number) => h("img", { src: local(index), alt: names[index] });
const pic = (src: string | null | undefined, alt: string) => h("img", { src: src || local(0), alt, decoding: "async" });
// Roblox's blank avatar: what a placeholder person looks like. Never a real or invented character.
const BLANK = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">'
  + '<g fill="#a3a2a5"><rect x="22" y="6" width="20" height="19" rx="5"/><rect x="20" y="27" width="24" height="22" rx="2"/>'
  + '<rect x="10" y="27" width="9" height="22" rx="2"/><rect x="45" y="27" width="9" height="22" rx="2"/>'
  + '<rect x="20" y="50" width="11" height="14" rx="2"/><rect x="33" y="50" width="11" height="14" rx="2"/></g>'
  + '<g fill="#3d3e42"><circle cx="28" cy="14" r="1.6"/><circle cx="36" cy="14" r="1.6"/></g>'
  + '<path d="M27 18.5q5 3.5 10 0" fill="none" stroke="#3d3e42" stroke-width="1.4" stroke-linecap="round"/></svg>');
const blank = (alt: string) => h("img", { src: BLANK, alt, class: "blank-avatar" });
/** Extra people in a preview: neutral placeholders, never real other accounts. */
const others = [{ display: "John Doe", name: "johndoe" }, { display: "Bob", name: "bob" }];
const line = (...parts: (Node | string | null)[]) => h("div", { class: "sample-line" }, ...parts);
const note = (text: string) => h("span", { class: "sample-note" }, text);
const pair = (left: string, right: string) => line(h("b", null, left), note(right));
const plate = (...parts: (Node | string | null)[]) => h("div", { class: "sample" }, ...parts);
const parts = [1, 2, 8, 3, 4, 5, 6, 7];
const costs = [65, 95, 125, 5, 5, 0, 50, 50];
const robux = (n: number) => n.toLocaleString("en-US") + " R$";

// Streamer mode hides the account on Roblox, so its previews keep to the bundled samples.
let live = true;
type Item = { img: string; name: string; price: number | null };
type Person = { display: string; name: string; head: string; body: string; type: string; colors: string[] | null; items: Item[]; total: number };
const sampleItems: Item[] = parts.map((part, i) => ({ img: local(part), name: names[part], price: costs[i] }));
function you(): Person {
  const m = live ? real("me") : undefined;
  if (!m) return { display: "Milo", name: "miloblocks", head: local(0), body: local(0), type: "R6", colors: null, items: sampleItems, total: 8 };
  return { display: m.display, name: m.name, head: m.head || local(0), body: m.body || m.head || local(0), type: m.type, colors: m.colors, total: m.total,
    items: m.items.map(it => ({ img: it.img || local(0), name: it.name, price: it.price })) };
}
type GameView = { name: string; icon: string; playing: number; visits: number; favorites: number; liked: number | null; maxPlayers: number; updated: number };
function game(): GameView {
  const g = live ? real("game") : undefined;
  if (!g) return { name: "Mountain Rescue", icon: local(0), playing: 2431, visits: 1_549_267, favorites: 36_210, liked: 94, maxPlayers: 20, updated: Date.now() - 12 * 60_000 };
  const t = Date.parse(g.updated);
  return { ...g, icon: g.icon || local(0), updated: Number.isFinite(t) ? t : Date.now() };
}
const name = (p = you()) => h("div", null, h("b", null, p.display), note("@" + p.name));
const price = (it: Item) => note(it.price === null ? "Off sale" : it.price ? robux(it.price) : "Free");
const worn = (prices: boolean, items = you().items) => h("div", { class: "worn" }, items.map(it =>
  h("div", null, pic(it.img, it.name), prices ? price(it) : null)));

function hoverCard(s: Settings, id: string) {
  // Mirror the small header, six body colors and compact item grid in content/peek.ts.
  const p = you();
  const dots = h("div", { class: "body-colors" }, h("b", null, p.type),
    Array.from({ length: 6 }, (_, i) => h("i", p.colors ? { style: { background: p.colors[i] } } : null)));
  const card = plate(line(pic(p.body, p.display), h("div", null, name(p), dots)), p.items.length ? worn(false, p.items) : note("Only the default look: no accessories or clothing."),
    line(`${p.total} items total · `, h("b", null, "View profile ", icon("arrow-right", 12))),
    s["peek.enabled"] && s["peek.outfits"] ? h("div", { class: "sample-footer" }, "Show outfits ▸") : null);
  card.classList.add("outfit");
  if (id === "peek.delay") {
    card.classList.add("show-delay");
    card.style.animationDelay = Number(s[id]) + "ms";
  }
  return card;
}

function avatarTabs() {
  return plate(h("b", null, "Avatar Editor"), h("div", { class: "sample-tabs" },
    ["Recent", "Characters", "Clothing", "Accessories", "Head & Body", "Animations"].map(tab => h("span", null, tab))),
    worn(false));
}

function community() {
  const g = live ? real("group") : undefined;
  if (!g) return plate(line(img(8), h("div", null, h("b", null, "Trail Club"), note("By @miloblocks"), "1.2K members")),
    pair("Shout", "Today"), "Meet us on the mountain trail!", h("div", { class: "sample-footer" }, "View community ", icon("arrow-right", 12)));
  return plate(line(pic(g.icon, g.name), h("div", null, h("b", null, g.name), note("By @" + (g.mine ? you().name : others[1].name)), short(g.members) + " members")),
    pair("Shout by @" + others[1].name, "Today"), "Welcome to the community!", h("div", { class: "sample-footer" }, "View community ", icon("arrow-right", 12)));
}

function wearing(s: Settings) {
  const compact = !!s["profile.wearing"], priced = compact && !!s["profile.prices"];
  const items = you().items;
  return plate(line(h("b", null, "Currently Wearing"),
    s["profile.viewOutfits"] ? h("span", { class: "sample-action" }, "View outfits") : null,
    s["profile.copyOutfit"] ? h("span", { class: "sample-action" }, "Copy outfit") : null,
    priced && s["outfits.cost"] ? note(robux(items.reduce((a, b) => a + (b.price ?? 0), 0))) : null),
    compact ? line("All", note("Accessories"), note("Clothing"), note("Body")) : null,
    compact ? worn(priced, items) : worn(false, items.slice(0, 4)));
}

function joining(s: Settings, id: string) {
  const mode = String(s["servers.joinMode"]);
  const menu = !!s["servers.quick"];
  const rules = choiceNames["servers.joinMode"];
  return plate(h("div", { class: "play-bar" }, h("b", null, icon("play", 17), "Play"),
    menu && s["servers.randomButton"] ? h("span", { class: id === "servers.randomButton" ? "emphasize" : "" }, icon("dice", 20)) : null,
    menu ? h("span", null, icon("chevron-down", 20)) : null),
    menu ? h("div", { class: "pick-server" }, h("div", null, "Random server"), h("div", null, "Smallest server"),
      h("div", null, "Fullest server"), line("Emptiest with at least", h("b", null, "5"), "players")) : null,
    pair("Clicking Play", menu ? rules[mode] : rules.roblox));
}

function servers(s: Settings) {
  const max = game().maxPlayers, few = Math.max(1, Math.round(max * .15)), many = Math.max(2, max - 2);
  return plate(pair("Servers", "Fewest players"), line(icon("check", 15), "Hide full", s["servers.health"] ? note("Hide near-empty") : null),
    ...[[few, 49], [many, 386]].map(([players, ms]) => h("div", { class: "sample-server" },
      pair(`${players} of ${max} players`, ms + " ms"),
      line(...Array.from({ length: Math.min(players, 3) }, (_, i) => blank(i ? "" : others[0].display)),
        s["servers.health"] && ms > 300 ? h("strong", null, "Laggy") : null,
        s["servers.region"] ? note(players === few ? "Chicago" : "Paris") : null))));
}

function privateServer(s: Settings) {
  const g = game(), p = you();
  return plate(pair("Private servers (1)", "My server"), line(pic(g.icon, g.name), `${p.display}’s server`, note(`1 of ${g.maxPlayers} players`)),
    s["servers.psQuick"]
      ? line(icon("check", 15), "Active", icon("check", 15), "Friends can join") : null,
    s["servers.psFriends"] ? line("Friends", blank(others[0].display), blank(others[1].display)) : null,
    line("Copy invite link", s["servers.psRegen"] ? note("Regenerate link…") : null));
}

function gameStats(s: Settings, id: string) {
  const stat = (name: string, count: string) => h("div", null, note(name), h("b", null, count));
  const overview = s["games.overview"], g = game();
  return plate(h("b", null, g.name),
    line(stat(overview ? "Playing now" : "Active", g.playing.toLocaleString("en-US")), stat("Visits", short(g.visits) + "+"), stat("Favorites", short(g.favorites) + "+")),
    id === "games.statTips" ? pair("Visits on hover", g.visits.toLocaleString("en-US")) : null,
    overview ? pair(g.liked === null ? "No ratings yet" : g.liked + "% liked", g.maxPlayers + " players per server") : null,
    s["games.updatedAgo"] ? note("Updated " + agoText(g.updated, Date.now(), "en-US")) : null,
    s["playtime.chip"] ? h("span", { class: "time-chip" }, "Played 2.5 h this week") : null);
}

function badges(s: Settings) {
  const date = s["games.badgeDate"];
  const found = live ? real("badges") : undefined;
  const list = found ?? [{ name: "Summit", icon: null, rarity: 2.1, owned: null }, { name: "First steps", icon: null, rarity: 78.2, owned: "2026-12-05T12:00:00Z" }];
  // Rarest first, as Roblox's own rarity sort shows them.
  const sorted = [...list].sort((a, b) => a.rarity - b.rarity);
  const owned = sorted.filter(b => b.owned);
  const rows = sorted.map(b => {
    const row = line(b.icon ? pic(b.icon, b.name) : icon(b.owned ? "star-filled" : "star", 22), b.name, note(b.rarity < .1 ? "<0.1%" : b.rarity.toFixed(1) + "%"));
    if (!b.owned && s["games.badgeOwnership"]) row.classList.add("unearned");
    return row;
  });
  const first = owned[0]?.owned ? new Date(owned[0].owned).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "";
  return plate(pair("Badges", date || s["games.badgeOwnership"] ? `You have ${owned.length} of ${sorted.length}` : ""),
    s["games.badgeSort"] ? line("Sort by", h("b", null, "Rarity", icon("chevron-down", 14))) : null,
    ...rows, date && first ? note("Earned on " + first) : null);
}

function gameTile(s: Settings, id: string) {
  const action = (key: string, glyph: Parameters<typeof icon>[0]) => s[key]
    ? h("span", { class: key === id ? "selected-action" : "" }, icon(glyph, 17)) : null;
  const top = line(action("discover.tilePlaylist", "list-plus"), action("discover.tileHide", "close"),
    action("discover.tileRandom", "dice"), action("discover.tilePlay", "play"));
  const bottom = line(action("discover.tileInfo", "info"), s["discover.tileServers"] ? note("View Servers") : null);
  const g = game();
  const tile = h("div", { class: "sample-tile" }, pic(g.icon, g.name), top,
    s["discover.tileFriends"] ? line(blank(others[0].display), note(others[0].display + " is playing")) : null, bottom);
  tile.classList.toggle("solo", !!s["discover.tilePlay"] && top.childElementCount === 1 && !bottom.childElementCount && !s["discover.tileFriends"]);
  return plate(tile, pair(g.name, g.liked === null ? short(g.playing) + " playing" : g.liked + "%"));
}

function privacySamples(): Record<PartId, [string, string]> {
  const p = you(), g = live ? real("group") : undefined;
  return {
    robux: ["Robux", "1,250"], ownName: ["Your name", "@" + p.name],
    friends: ["Friends", `${others[0].display} and ${others[1].display}`], chat: ["Chat", "Join my game?"],
    groups: ["Community", g?.name ?? "Trail Club"], amounts: ["Transactions", "−150 Robux"],
    trades: ["Trade offer", p.items[0]?.name || "Trail pack"], servers: ["Private server", `${p.display}’s server`],
    personal: ["Email", "john.doe@example.com"], roxtra: ["Playtime", "2 h 15 min"],
  };
}

function privacy(s: Settings, id: string) {
  const part = PART_IDS.find(key => partKey(key) === id);
  const samples = privacySamples();
  if (part) return plate(pair(...samples[part]), pair("When hidden", "••••••"));
  const hidden = enabledParts(s);
  return plate(...PART_IDS.map(key => {
    const [label, value] = samples[key];
    return pair(label, hidden.includes(key) ? "••••••" : value);
  }));
}

function sidebar(s: Settings, id: string) {
  const tiny = !!s["bar.sidebarTiny"];
  const hidden = menuShown({ tiny, toggle: !!s["bar.sidebarToggle"], hidden: !!s["bar.sidebarHidden"],
    pinned: !!s["bar.sidebarPinned"], hidePlus: !!s["bar.hidePlus"] }, innerWidth) === false;
  const menu = h("div", { class: "sample-menu" }, line(icon("home", 16), tiny ? null : "Home"),
    line(icon("profile", 16), tiny ? null : "Profile"), line(icon("friends", 16), tiny ? null : "Friends"));
  const p = you();
  return plate(line(s["bar.sidebarToggle"] ? "☰" : null, h("b", null, "Roblox")),
    line(hidden ? null : menu, h("div", { class: "sample-page" }, pic(p.body, p.display), h("b", null, p.display))),
    hidden && id !== "bar.sidebarHidden" ? note("The sidebar stays closed until you open it with the menu button.") : null);
}

function search(s: Settings, id: string) {
  const suggestions = id === "search.navSuggest" || id === "search.navPower";
  const p = you(), g = game(), item = p.items[0], group = live ? real("group") : undefined;
  const results: [string, Node, string, string][] = [
    ["users", pic(p.head, p.display), p.display, "Player"], ["games", pic(g.icon, g.name), g.name, "Game"],
    ["items", item ? pic(item.img, item.name) : img(1), item?.name || names[1], "Item"],
    ["groups", group ? pic(group.icon, group.name) : img(3), group?.name ?? "Trail Club", "Community"],
  ];
  const visible = suggestions ? results : results.filter(([key]) => s["search." + key]);
  const keys = shortcutLabel(String(s["search.shortcut"]));
  return plate(line(icon("search", 17), p.display, note(suggestions ? "Roblox search" : "Power Search")),
    ...visible.map(([, picture, text, category]) => line(picture, text, note(category))),
    suggestions && s["search.navPower"] && s["search.enabled"]
      ? h("div", { class: "sample-footer" }, line(icon("search", 14), "Open in Power Search", keys ? note(keys) : null)) : null,
    visible.length ? null : note("No players, games, items or communities selected."));
}

function market() {
  const ns = "http://www.w3.org/2000/svg";
  const graph = document.createElementNS(ns, "svg");
  graph.setAttribute("viewBox", "0 0 288 98");
  graph.setAttribute("aria-hidden", "true");
  const prices = [85, 88, 86, 92, 86, 89, 80, 82, 88, 92, 93, 95, 91, 93, 99, 107, 102, 99, 101, 95, 93, 94, 102, 108, 105, 112, 106, 108, 114, 115];
  const linePlot = document.createElementNS(ns, "polyline");
  linePlot.setAttribute("points", prices.map((price, i) => `${i * 9.8 + 2},${92 - (price - 80) * 2.4}`).join(" "));
  graph.append(linePlot);
  return plate(pair("Average sale price", "30 days"), graph, pair("80 R$", "115 R$"));
}

function trade(s: Settings) {
  const metric = s["trades.rolimons"] && s["trades.valueBasis"] === "value" ? "Rolimon’s value" : "Recent average price";
  const fair = Number(s["trades.fairBand"]) >= 10;
  // Two of your priced items close enough in value to make a believable offer, else the samples.
  const items = you().items.filter(it => it.price).sort((x, y) => x.price! - y.price!);
  let pairAt = -1;
  for (let i = 1; i < items.length; i++) if (items[i].price! <= items[i - 1].price! * 1.5 && (pairAt < 0 || items[i].price! > items[pairAt].price!)) pairAt = i;
  const [give, get] = pairAt > 0 ? [items[pairAt - 1], items[pairAt]] : [{ img: local(1), name: names[1], price: 500 }, { img: local(2), name: names[2], price: 550 }];
  const a = give.price ?? 0, b = get.price ?? 0, diff = b - a;
  return plate(pair(metric, fair ? "Fair" : (diff >= 0 ? "+" : "−") + Math.round(Math.abs(diff) / Math.max(a, 1) * 100) + "%"),
    line(pic(give.img, give.name), "You give", note(robux(a))),
    line(pic(get.img, get.name), "You receive", note(robux(b))), pair("Difference", (diff >= 0 ? "+" : "−") + robux(Math.abs(diff))));
}

function appearance(s: Settings) {
  const p = you();
  const box = h("div", { class: "appearance" }, pic(p.head, p.display), h("div", null, name(p), note("Dark mode")), h("span", null, "Accent"));
  box.classList.toggle("black", !!s["theme.amoled"]);
  box.dataset.font = String(s["theme.font"]);
  box.dataset.corners = String(s["theme.roundness"]);
  const accent = String(s["theme.accent"]);
  if (s["theme.accentOn"] && /^#[0-9a-f]{6}$/i.test(accent)) box.style.setProperty("--example-color", accent);
  return box;
}

function balance(s: Settings) {
  const precision = String(s["ui.robuxPrecision"]);
  const shown = isPrecision(precision) && precision !== "default" ? formatBalance(1234567, precision, "en-US") : "1M+";
  return plate(pair("Robux", shown), s["ui.robuxExact"] ? pair("On hover", "1,234,567 Robux") : null);
}
function friends(s: Settings) {
  const people = [...others, { display: "Jane Doe", name: "janedoe" }];
  const status = ["In Studio", "Online", "1 h ago"];
  return plate(h("b", null, "Friends"), h("div", { class: "sample-friends" },
    people.map((who, i) => h("div", null, blank(who.display), h("b", null, who.display),
      s["home.usernames"] ? note("@" + who.name) : null,
      s["home.status"] ? note(status[i]) : null))));
}

type Render = (s: Settings, id: string) => HTMLElement;
const scenes = new Map<string, Render>();
function register(draw: Render, ...keys: string[]) { for (const id of keys) scenes.set(id, draw); }
register(hoverCard, "peek.enabled", "peek.delay", "peek.outfits");
register(community, "peek.groups");
register(avatarTabs, "avatar.wrap");
register(wearing, "profile.wearing", "profile.prices", "outfits.cost", "profile.copyOutfit", "profile.viewOutfits");
register(joining, "servers.quick", "servers.joinMode", "servers.randomButton");
register(privateServer, "servers.private", "servers.psQuick", "servers.psRegen", "servers.psFriends");
register(servers, "servers.enabled", "servers.health", "servers.region");
register(gameStats, "playtime.chip", "games.overview", "games.statTips", "games.updatedAgo");
register(badges, "games.badges", "games.badgeSort", "games.badgeDate", "games.badgeOwnership");
register(gameTile, "discover.tileButtons", "discover.tilePlay", "discover.tilePlaylist", "discover.tileHide",
  "discover.tileRandom", "discover.tileInfo", "discover.tileServers", "discover.tileFriends");
register(privacy, "streamer.preset", ...PART_IDS.map(partKey));
register(sidebar, "bar.sidebarTiny", "bar.sidebarToggle", "bar.sidebarHidden", "bar.sidebarPinned");
register(search, "search.enabled", "search.users", "search.games", "search.items", "search.groups", "search.navSuggest", "search.navPower");
register(market, "item.insights");
register(trade, "trades.insights", "trades.fairBand", "trades.valueBasis", "trades.rolimons");
register(appearance, "theme.amoled", "theme.accentOn", "theme.accent", "theme.roundness", "theme.font");
register(balance, "ui.robuxPrecision", "ui.robuxExact");
register(friends, "home.usernames", "home.status");

export function examples(root: HTMLElement, rows: Rows, signal: AbortSignal) {
  const viewport = matchMedia("(min-width: 1040px) and (min-height: 540px)");
  // Roblox's sidebar can use several hundred pixels of a wide viewport.
  const layout = root.closest<HTMLElement>("#shell")!;
  const canDock = () => viewport.matches && layout.clientWidth >= 1000;
  let wide = canDock();
  const supported = [...scenes.keys()].filter(id => rows.get(id)?.more);
  const list = h("div", { class: "settings-list" }, [...root.querySelectorAll<HTMLElement>(":scope > .grp")]);
  const dock = h("section", { class: "example-dock", "aria-label": "Setting preview", hidden: true });
  root.append(h("div", { class: "settings-panes" }, list, dock));
  let current: Settings;
  let active = "";
  let timer = 0;

  function paint(id: string, target: HTMLElement) {
    const { ctl, o } = rows.get(id)!;
    const off = ctl.disabled || (o.type === "toggle" && !current[id]) || (id === "streamer.preset" && current[id] === "off");
    // Illustrate what enabling this control would add, without writing any preferences.
    const example = { ...current };
    if (off) {
      for (let key: string | undefined = id; key; key = rows.get(key)?.o.parent) {
        if (rows.get(key)?.o.type === "toggle") example[key] = true;
      }
      if (o.requires) example[o.requires] = true;
      if (id === "streamer.preset") example[id] = togglePreset(current[id], current["streamer.last"]);
    }
    target.classList.toggle("is-off", off);
    live = !enabledParts(current).length;
    const draw = scenes.get(id)!;
    const card = draw(example, id);
    const mask = draw === hoverCard || draw === friends ? "friends" : draw === community ? "groups"
      : draw === privateServer ? "servers" : draw === balance ? "robux" : null;
    if (target === dock || off) {
      const label = target === dock ? h("b", null, o.label) : null;
      const caption = off && id === "streamer.preset" ? choiceNames[id][String(example[id])] + " preview"
        : off ? "Preview if enabled" : "Example";
      target.replaceChildren(h("div", { class: "example-title" }, label, caption), card);
    } else target.replaceChildren(card);
    const parts = enabledParts(current);
    const masked = mask && parts.includes(mask) ? "this on Roblox"
      : id === "playtime.chip" && parts.includes("roxtra") ? "playtime on game pages"
      : draw === trade && parts.includes("trades") ? "values on the standard Trades page"
      : draw === trade && parts.includes("roxtra") ? "the Trade insights panel" : "";
    if (masked) target.append(h("p", { class: "mask-note" }, `Streamer mode masks ${masked}. Only sample data appears here.`));
  }

  function show(id: string) {
    clearTimeout(timer);
    if (!current || id === active) return;
    rows.get(active)?.el.classList.remove("previewing");
    active = id;
    dock.hidden = !id;
    if (id) {
      rows.get(id)!.el.classList.add("previewing");
      paint(id, dock);
    } else dock.replaceChildren();
  }

  function inline(id: string) {
    const more = rows.get(id)!.more!;
    let panel = more.querySelector<HTMLElement>(".inline-example");
    if (wide || !more.open) return panel?.remove();
    if (!panel) {
      panel = h("div", { class: "inline-example" });
      more.querySelector("summary")!.after(panel);
    }
    paint(id, panel);
  }

  // Only the picture changes while browsing. Reserve its column for the whole tab.
  let hovered: Element | null = null;
  function leave() { clearTimeout(timer); hovered = null; }
  function follow(e: Event) {
    if (!wide) return;
    const row = (e.target as Element).closest<HTMLElement>(".row");
    if (!row || (e.type === "pointermove" && row === hovered)) return;
    const id = row.dataset.id!;
    const next = supported.includes(id) ? id : "";
    leave();
    if (e.type === "focusin") show(next);
    else {
      hovered = row;
      // Crossing a row without an example shouldn't flash an empty panel.
      timer = window.setTimeout(() => show(next), next ? 110 : 240);
    }
  }
  // Keyboard scrolling also fires pointerover beneath a stationary mouse.
  list.addEventListener("pointermove", follow, { signal });
  list.addEventListener("focusin", follow, { signal });
  list.addEventListener("pointerleave", leave, { signal });
  for (const id of supported) {
    const { more, o } = rows.get(id)!;
    const summary = more!.querySelector("summary")!;
    summary.append(h("span", { class: "preview-link" }, "Preview"));
    summary.title = "Preview and details for " + o.label;
    summary.setAttribute("aria-label", summary.title);
    summary.addEventListener("click", () => { if (wide) show(id); }, { signal });
    more!.addEventListener("toggle", () => inline(id), { signal });
  }

  function filtered() {
    leave();
    const visible = supported.filter(id => {
      const { el, group } = rows.get(id)!;
      return !el.hidden && !group.section.hidden && !group.body.hidden;
    });
    root.classList.toggle("with-examples", wide && visible.length > 0);
    const focused = list.querySelector<HTMLElement>(".row:focus-within")?.dataset.id;
    const matches = visible.filter(id => !rows.get(id)!.el.classList.contains("ctx"));
    const next = focused && visible.includes(focused) ? focused : matches.includes(active) ? active : matches[0];
    show(wide ? next ?? "" : "");
    for (const id of visible) if (rows.get(id)!.more!.open) inline(id);
  }
  function resize() {
    const next = canDock();
    if (wide === next) return;
    wide = next;
    filtered();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(layout);
  viewport.addEventListener("change", resize, { signal });
  // Real account data arrives after the first paint: redraw what is on screen, nothing else.
  const stop = onRealData(() => {
    if (!current) return;
    if (active) paint(active, dock);
    for (const id of supported) if (rows.get(id)!.more!.querySelector(".inline-example")) inline(id);
  });
  signal.addEventListener("abort", () => { observer.disconnect(); clearTimeout(timer); stop(); }, { once: true });
  return {
    filtered,
    sync(s: Settings) {
      current = s;
      if (active) paint(active, dock);
      else for (const id of supported) if (rows.get(id)!.more!.open) inline(id);
    },
  };
}
