// These are inert examples. Only local artwork and invented data appear here.
import { h } from "../shared/dom";
import { icon } from "../shared/icons";
import { menuShown } from "../shared/bars";
import { formatBalance, isPrecision } from "../shared/navbal";
import { shortcutLabel } from "../shared/powersearchCfg";
import { enabledParts, PART_IDS, partKey, togglePreset, type PartId } from "../shared/streamer";
import { choiceNames } from "./labels";
import type { Settings } from "../shared/settings";
import type { SettingsPage } from "../shared/settingsUi";

type Rows = Parameters<SettingsPage>[0];
const names = ["Milo", "Red beanie", "Studio headphones", "Graphite hoodie", "Cargo pants", "Smile", "Right sneaker", "Left sneaker", "Trail pack"];
const img = (index: number) => h("img", { src: chrome.runtime.getURL(`options/settings-assets/outfit-${index}.png`), alt: names[index] });
const line = (...parts: (Node | string | null)[]) => h("div", { class: "sample-line" }, ...parts);
const note = (text: string) => h("span", { class: "sample-note" }, text);
const pair = (left: string, right: string) => line(h("b", null, left), note(right));
const plate = (...parts: (Node | string | null)[]) => h("div", { class: "sample" }, ...parts);
const name = () => h("div", null, h("b", null, "Milo"), note("@miloblocks"));
const parts = [1, 2, 8, 3, 4, 5, 6, 7];
const costs = [65, 95, 125, 5, 5, 0, 50, 50];
const worn = (prices: boolean, items = parts) => h("div", { class: "worn" }, items.map((part, i) =>
  h("div", null, img(part), prices ? note(costs[i] ? costs[i] + " R$" : "Free") : null)));

function hoverCard(s: Settings, id: string) {
  // Mirror the small header, six body colors and compact item grid in content/peek.ts.
  const dots = h("div", { class: "body-colors" }, h("b", null, "R6"),
    Array.from({ length: 6 }, () => h("i")));
  const card = plate(line(img(0), h("div", null, name(), dots)), worn(false),
    line("8 items total · ", h("b", null, "View profile ", icon("arrow-right", 12))),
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
  return plate(line(img(8), h("div", null, h("b", null, "Trail Club"), note("By @miloblocks"), "1.2K members")),
    pair("Shout", "Today"), "Meet us on the mountain trail!", h("div", { class: "sample-footer" }, "View community ", icon("arrow-right", 12)));
}

function wearing(s: Settings) {
  const compact = !!s["profile.wearing"], price = compact && !!s["profile.prices"];
  return plate(line(h("b", null, "Currently Wearing"),
    s["profile.viewOutfits"] ? h("span", { class: "sample-action" }, "View outfits") : null,
    s["profile.copyOutfit"] ? h("span", { class: "sample-action" }, "Copy outfit") : null,
    price && s["outfits.cost"] ? note(costs.reduce((a, b) => a + b) + " R$") : null),
    compact ? line("All", note("Accessories"), note("Clothing"), note("Body")) : null,
    compact ? worn(price) : worn(false, parts.slice(0, 4)));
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
  return plate(pair("Servers", "Fewest players"), line(icon("check", 15), "Hide full", s["servers.health"] ? note("Hide near-empty") : null),
    ...[[3, 49], [11, 386]].map(([players, ms]) => h("div", { class: "sample-server" },
      pair(`${players} of 20 players`, ms + " ms"),
      line(img(0), s["servers.health"] && ms > 300 ? h("strong", null, "Laggy") : null,
        s["servers.region"] ? note(players === 3 ? "Chicago" : "Paris") : null))));
}

function privateServer(s: Settings) {
  return plate(pair("Private servers (1)", "My server"), line(img(0), "Milo’s trail", note("0 of 20 players")),
    s["servers.psQuick"]
      ? line(icon("check", 15), "Active", icon("check", 15), "Friends can join") : null,
    s["servers.psFriends"] ? line("Friends", img(0), img(0)) : null,
    line("Copy invite link", s["servers.psRegen"] ? note("Regenerate link…") : null));
}

function gameStats(s: Settings, id: string) {
  const stat = (name: string, count: string) => h("div", null, note(name), h("b", null, count));
  const overview = s["games.overview"];
  return plate(h("b", null, "Milo’s Mountain"),
    line(stat(overview ? "Playing now" : "Active", "2.4K"), stat("Visits", "1.5M"), stat("Favorites", "36K")),
    id === "games.statTips" ? pair("Visits on hover", "1,549,267") : null,
    overview ? pair("94% liked", "20 players per server") : null,
    s["games.updatedAgo"] ? note("Updated 12 minutes ago") : null,
    s["playtime.chip"] ? h("span", { class: "time-chip" }, "Played 2.5 h this week") : null);
}

function badges(s: Settings) {
  const date = s["games.badgeDate"];
  const unearned = line(icon("star", 22), "Summit", note("2.1%"));
  if (s["games.badgeOwnership"]) unearned.classList.add("unearned");
  return plate(pair("Badges", date || s["games.badgeOwnership"] ? "You have 1 of 2" : ""),
    s["games.badgeSort"] ? line("Sort by", h("b", null, "Rarity", icon("chevron-down", 14))) : null,
    unearned, line(icon("star-filled", 22), "First steps", note("78.2%")),
    date ? note("Earned on Dec 5, 2026") : null);
}

function gameTile(s: Settings, id: string) {
  const action = (key: string, glyph: Parameters<typeof icon>[0]) => s[key]
    ? h("span", { class: key === id ? "selected-action" : "" }, icon(glyph, 17)) : null;
  const top = line(action("discover.tilePlaylist", "list-plus"), action("discover.tileHide", "close"),
    action("discover.tileRandom", "dice"), action("discover.tilePlay", "play"));
  const bottom = line(action("discover.tileInfo", "info"), s["discover.tileServers"] ? note("View Servers") : null);
  const tile = h("div", { class: "sample-tile" }, img(0), top, s["discover.tileFriends"] ? line(img(5), note("Milo is playing")) : null, bottom);
  tile.classList.toggle("solo", !!s["discover.tilePlay"] && top.childElementCount === 1 && !bottom.childElementCount && !s["discover.tileFriends"]);
  return plate(tile, pair("Mountain Rescue", "94%"));
}

const privacySamples: Record<PartId, [string, string]> = {
  robux: ["Robux", "1,250"], ownName: ["Your name", "@miloblocks"],
  friends: ["Friends", "Kit and Ash"], chat: ["Chat", "Join my game?"],
  groups: ["Community", "Trail Club"], amounts: ["Transactions", "−150 Robux"],
  trades: ["Trade offer", "Trail pack"], servers: ["Private server", "Milo’s server"],
  personal: ["Email", "kit@example.org"], roxtra: ["Playtime", "2 h 15 min"],
};

function privacy(s: Settings, id: string) {
  const part = PART_IDS.find(key => partKey(key) === id);
  if (part) return plate(pair(...privacySamples[part]), pair("When hidden", "••••••"));
  const hidden = enabledParts(s);
  return plate(...PART_IDS.map(key => {
    const [label, value] = privacySamples[key];
    return pair(label, hidden.includes(key) ? "••••••" : value);
  }));
}

function sidebar(s: Settings, id: string) {
  const tiny = !!s["bar.sidebarTiny"];
  const hidden = menuShown({ tiny, toggle: !!s["bar.sidebarToggle"], hidden: !!s["bar.sidebarHidden"],
    pinned: !!s["bar.sidebarPinned"], hidePlus: !!s["bar.hidePlus"] }, innerWidth) === false;
  const menu = h("div", { class: "sample-menu" }, line(icon("home", 16), tiny ? null : "Home"),
    line(icon("profile", 16), tiny ? null : "Profile"), line(icon("friends", 16), tiny ? null : "Friends"));
  return plate(line(s["bar.sidebarToggle"] ? "☰" : null, h("b", null, "Roblox")),
    line(hidden ? null : menu, h("div", { class: "sample-page" }, img(0), h("b", null, "Milo"))),
    hidden && id !== "bar.sidebarHidden" ? note("The sidebar stays closed until you open it with the menu button.") : null);
}

function search(s: Settings, id: string) {
  const suggestions = id === "search.navSuggest" || id === "search.navPower";
  const results: [string, number, string, string][] = [
    ["users", 0, "Milo", "Player"], ["games", 8, "Milo’s Mountain", "Game"],
    ["items", 1, "Milo’s red beanie", "Item"], ["groups", 3, "Milo’s Club", "Community"],
  ];
  const visible = suggestions ? results : results.filter(([key]) => s["search." + key]);
  const keys = shortcutLabel(String(s["search.shortcut"]));
  return plate(line(icon("search", 17), "Milo", note(suggestions ? "Roblox search" : "Power Search")),
    ...visible.map(([, i, text, category]) => line(img(i), text, note(category))),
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
  return plate(pair(metric, fair ? "Fair" : "+10%"), line(img(1), "You give", note("500 R$")),
    line(img(2), "You receive", note("550 R$")), pair("Difference", "+50 R$"));
}

function appearance(s: Settings) {
  const box = h("div", { class: "appearance" }, img(0), h("div", null, name(), note("Dark mode")), h("span", null, "Accent"));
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
  return plate(h("b", null, "Friends"), h("div", { class: "sample-friends" },
    ["Milo", "Kit", "Ash"].map((who, i) => h("div", null, img(0), h("b", null, who),
      s["home.usernames"] ? note(["@miloblocks", "@kitcam", "@ashski"][i]) : null,
      s["home.status"] ? note(["In Studio", "Online", "1 h ago"][i]) : null))));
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
  signal.addEventListener("abort", () => { observer.disconnect(); clearTimeout(timer); }, { once: true });
  return {
    filtered,
    sync(s: Settings) {
      current = s;
      if (active) paint(active, dock);
      else for (const id of supported) if (rows.get(id)!.more!.open) inline(id);
    },
  };
}
