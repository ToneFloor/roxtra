// One small picture per kind of setting. Each reads the settings it is about, so it changes as you change them.
import type { Part } from "../../look/public.shared";
import type { Values } from "../model";
import { agoText } from "../../games/public.shared";
import { short } from "./data";
import { blank, foot, h, icon, line, note, OTHERS, pair, plate, robux, svg, type Cast, type Thing } from "./draw";

export type Scene = (s: Values, id: string, c: Cast, hidden: readonly Part[]) => HTMLElement;

const who = (display: string, name: string) => h("div", null, h("b", null, display), note(`@${name}`));
const worn = (c: Cast, items: readonly Thing[], prices: boolean) => h("div", { class: "worn" }, items.map((it) => h("div", null, c.pic(it.img, it.name), prices ? note(it.price === null ? "Off sale" : it.price ? robux(it.price) : "Free") : null)));

const hoverCard: Scene = (s, id, c) => {
  const p = c.you(), card = plate(
    line(c.pic(p.body, p.display), h("div", null, who(p.display, p.name), h("div", { class: "body-colors" }, h("b", null, p.type), Array.from({ length: 6 }, (_, i) => h("i", p.colors ? { style: `background:${p.colors[i]}` } : null))))),
    p.items.length ? worn(c, p.items, false) : note("Only the default look: no accessories or clothing."),
    line(`${p.total} items total · `, h("b", null, "View profile")), !!s["peek.enabled"] && !!s["peek.outfits"] && foot("Show outfits ▸"));
  card.classList.add("outfit");
  if (id === "peek.delay") { card.classList.add("late"); card.style.setProperty("--late", `${Number(s[id])}ms`); }
  return card;
};
const community: Scene = (_, _id, c) => {
  const g = c.group(), you = c.you();
  return plate(line(c.pic(g ? g.icon : c.sample(8), g?.name ?? "Trail Club"), h("div", null, h("b", null, g?.name ?? "Trail Club"), note(`By @${!g || g.mine ? you.name : OTHERS[1].name}`), `${g ? short(g.members) : "1.2K"} members`)),
    pair(`Shout by @${OTHERS[1].name}`, "Today"), g ? "Welcome to the community!" : "Meet us on the mountain trail!", foot("View community"));
};
const avatarTabs: Scene = (_, _id, c) => plate(h("b", null, "Avatar Editor"), h("div", { class: "s-tabs" }, ["Recent", "Characters", "Clothing", "Accessories", "Head & Body", "Animations"].map((t) => h("span", null, t))), worn(c, c.you().items, false));
const wearing: Scene = (s, _id, c) => {
  const { items } = c.you(), compact = !!s["profile.wearing"], priced = compact && !!s["profile.prices"], known = items.filter((i) => i.price !== null);
  return plate(line(h("b", null, "Currently Wearing"), !!s["profile.viewOutfits"] && h("span", { class: "s-act" }, "View outfits"), !!s["profile.copyOutfit"] && h("span", { class: "s-act" }, "Copy outfit"),
    priced && !!s["outfits.cost"] && note(known.length ? robux(known.reduce((a, b) => a + (b.price ?? 0), 0)) : "Price unknown")),
  compact && line("All", note("Accessories"), note("Clothing"), note("Body")), worn(c, compact ? items : items.slice(0, 4), priced));
};
const JOIN: Readonly<Record<string, string>> = { roblox: "Roblox chooses", random: "Random server", smallest: "Smallest server", fullest: "Fullest server", closest: "Lowest ping" };
const joining: Scene = (s, id) => {
  const menu = !!s["servers.quick"];
  return plate(h("div", { class: "s-play" }, h("b", null, icon("play", 17), "Play"), menu && !!s["servers.randomButton"] && h("span", { class: id === "servers.randomButton" ? "on" : "" }, icon("dice", 20)), menu && h("span", null, icon("down", 20))),
    menu && h("div", { class: "s-menu" }, ["Random server", "Smallest server", "Fullest server"].map((t) => h("div", null, t)), line("Emptiest with at least", h("b", null, "5"), "players")),
    pair("Clicking Play", JOIN[menu ? String(s["servers.joinMode"]) : "roblox"] ?? ""));
};
const servers: Scene = (s, _id, c) => {
  const max = c.game().maxPlayers, few = Math.max(1, Math.round(max * 0.15)), many = Math.max(2, max - 2), health = !!s["servers.health"];
  return plate(pair("Servers", "Fewest players"), line(icon("check", 15), "Hide full", health && note("Hide near-empty")), ...([[few, 49, "Chicago"], [many, 386, "Paris"]] as const).map(([n, ms, city]) => h("div", { class: "s-server" }, pair(`${n} of ${max} players`, `${ms} ms`),
    line(...Array.from({ length: Math.min(n, 3) }, (_, i) => blank(i ? "" : OTHERS[0].display)), health && ms > 300 && h("strong", null, "Laggy"), !!s["servers.region"] && note(city)))));
};
const privateServer: Scene = (s, _id, c) => {
  const g = c.game();
  return plate(pair("Private servers (1)", "My server"), line(c.pic(g.icon, g.name), `${c.you().display}’s server`, note(`1 of ${g.maxPlayers} players`)),
    !!s["servers.psQuick"] && line(icon("check", 15), "Active", icon("check", 15), "Friends can join"), !!s["servers.psFriends"] && line("Friends", blank(OTHERS[0].display), blank(OTHERS[1].display)), line("Copy invite link", !!s["servers.psRegen"] && note("Regenerate link…")));
};
const gameStats: Scene = (s, id, c) => {
  const stat = (name: string, n: string) => h("div", null, note(name), h("b", null, n)), over = !!s["games.overview"], g = c.game();
  return plate(h("b", null, g.name), line(stat(over ? "Playing now" : "Active", g.playing.toLocaleString("en-US")), stat("Visits", `${short(g.visits)}+`), stat("Favorites", `${short(g.favorites)}+`)),
    id === "games.statTips" && pair("Visits on hover", g.visits.toLocaleString("en-US")), over && pair(g.liked === null ? "No ratings yet" : `${g.liked}% liked`, `${g.maxPlayers} players per server`),
    !!s["games.updatedAgo"] && note(Number.isFinite(g.updated) ? `Updated ${agoText(g.updated, Date.now(), "en-US")}` : "Update time unknown"), !!s["playtime.chip"] && h("span", { class: "s-chip" }, "Played 2.5 h this week"));
};
const badges: Scene = (s, _id, c) => {
  const list = [...c.badges() ?? [{ name: "Summit", icon: null, rarity: 2.1, owned: null }, { name: "First steps", icon: null, rarity: 78.2, owned: "2026-12-05T12:00:00Z" }]].sort((a, b) => a.rarity - b.rarity);
  const mine = list.filter((b) => b.owned), date = !!s["games.badgeDate"], own = !!s["games.badgeOwnership"], first = mine[0]?.owned;
  return plate(pair("Badges", date || own ? `You have ${mine.length} of ${list.length}` : ""), !!s["games.badgeSort"] && line("Sort by", h("b", null, "Rarity", icon("down", 14))),
    ...list.map((b) => { const r = line(b.icon ? c.pic(b.icon, b.name) : icon("star", 22), b.name, note(b.rarity < 0.1 ? "<0.1%" : `${b.rarity.toFixed(1)}%`)); r.classList.toggle("dim", !b.owned && own); return r; }),
    date && !!first && note(`Earned on ${new Date(first).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`));
};
const gameTile: Scene = (s, id, c) => {
  const act = (key: string, name: Parameters<typeof icon>[0]) => !!s[key] && h("span", { class: key === id ? "on" : "" }, icon(name, 17)), friends = !!s["discover.tileFriends"], g = c.game();
  const top = line(act("discover.tilePlaylist", "plus"), act("discover.tileHide", "close"), act("discover.tileRandom", "dice"), act("discover.tilePlay", "play")), bottom = line(act("discover.tileInfo", "info"), !!s["discover.tileServers"] && note("View Servers"));
  const tile = h("div", { class: "s-tile" }, c.pic(g.icon, g.name), top, friends && line(blank(OTHERS[0].display), note(`${OTHERS[0].display} is playing`)), bottom);
  tile.classList.toggle("solo", !!s["discover.tilePlay"] && top.childElementCount === 1 && !bottom.childElementCount && !friends);
  return plate(tile, pair(g.name, g.liked === null ? `${short(g.playing)} playing` : `${g.liked}%`));
};
const PART_ORDER: readonly Part[] = ["robux", "ownName", "friends", "chat", "groups", "amounts", "trades", "servers", "personal", "roxtra"];
const privacy: Scene = (_, id, c, hidden) => {
  const p = c.you(), text: Record<Part, readonly [string, string]> = {
    robux: ["Robux", "1,250"], ownName: ["Your name", `@${p.name}`], friends: ["Friends", `${OTHERS[0].display} and ${OTHERS[1].display}`], chat: ["Chat", "Join my game?"], groups: ["Community", c.group()?.name ?? "Trail Club"],
    amounts: ["Transactions", "−150 Robux"], trades: ["Trade offer", p.items[0]?.name || "Trail pack"], servers: ["Private server", `${p.display}’s server`], personal: ["Email", "john.doe@example.com"], roxtra: ["Playtime", "2 h 15 min"],
  };
  const one = PART_ORDER.find((k) => id === `streamer.p.${k}`);
  return one ? plate(pair(...text[one] as [string, string]), pair("When hidden", "••••••")) : plate(...PART_ORDER.map((k) => pair(text[k][0], hidden.includes(k) ? "••••••" : text[k][1])));
};
const sidebar: Scene = (s, id, c) => {
  const tiny = !!s["bar.sidebarTiny"], closed = !!s["bar.sidebarToggle"] && !!s["bar.sidebarHidden"], p = c.you();
  return plate(line(!!s["bar.sidebarToggle"] && "☰", h("b", null, "Roblox")),
    line(!closed && h("div", { class: "s-side" }, ([["home", "Home"], ["person", "Profile"], ["people", "Friends"]] as const).map(([i, t]) => line(icon(i), !tiny && t))), h("div", { class: "s-page" }, c.pic(p.body, p.display), h("b", null, p.display))),
    closed && id !== "bar.sidebarHidden" && note("The sidebar stays closed until you open it with the menu button."));
};
const KEYS: Readonly<Record<string, string>> = { "ctrl+k": "Ctrl+K", "alt+k": "Alt+K", "ctrl+/": "Ctrl+/" };
const search: Scene = (s, id, c) => {
  const own = id === "search.navSuggest" || id === "search.navPower", p = c.you(), g = c.game(), group = c.group(), item = p.items[0];
  const all = ([["users", p.head, p.display, "Player"], ["games", g.icon, g.name, "Game"], ["items", item?.img ?? c.sample(1), item?.name || "Red beanie", "Item"], ["groups", group ? group.icon : c.sample(3), group?.name ?? "Trail Club", "Community"]] as const).filter(([k]) => own || s[`search.${k}`]);
  const keys = KEYS[String(s["search.shortcut"])];
  return plate(line(icon("search", 17), p.display, note(own ? "Roblox search" : "Power Search")), ...all.map(([, src, name, kind]) => line(c.pic(src, name), name, note(kind))),
    own && !!s["search.navPower"] && !!s["search.enabled"] && foot(line(icon("search", 14), "Open in Power Search", !!keys && note(keys))), !all.length && note("No players, games, items or communities selected."));
};
const PRICES = [85, 88, 86, 92, 86, 89, 80, 82, 88, 92, 93, 95, 91, 93, 99, 107, 102, 99, 101, 95, 93, 94, 102, 108, 105, 112, 106, 108, 114, 115];
const market: Scene = () => { const g = svg("0 0 288 98", "polyline", { points: PRICES.map((p, i) => `${i * 9.8 + 2},${92 - (p - 80) * 2.4}`).join(" ") }); g.classList.add("s-graph"); return plate(pair("Average sale price", "30 days"), g, pair("80 R$", "115 R$")); };
const trade: Scene = (s, _id, c) => {
  // two of your priced items that are close enough to be a believable offer, else the samples
  const items = c.you().items.filter((i): i is Thing & { price: number } => !!i.price).sort((a, b) => a.price - b.price);
  const at = items.reduce((last, it, i) => (i > 0 && it.price <= items[i - 1]!.price * 1.5 ? i : last), -1);
  const give = items[at - 1] ?? { img: c.sample(1), name: "Red beanie", price: 500 }, get = (at > 0 && items[at]) || { img: c.sample(2), name: "Studio headphones", price: 550 }, diff = get.price - give.price;
  return plate(pair(s["trades.rolimons"] && s["trades.valueBasis"] === "value" ? "Rolimon’s value" : "Recent average price", Number(s["trades.fairBand"]) >= 10 ? "Fair" : `+${Math.round((diff / Math.max(give.price, 1)) * 100)}%`),
    line(c.pic(give.img, give.name), "You give", note(robux(give.price))), line(c.pic(get.img, get.name), "You receive", note(robux(get.price))), pair("Difference", `+${robux(diff)}`));
};
const appearance: Scene = (s, _id, c) => {
  const p = c.you(), box = h("div", { class: "sample appearance" }, c.pic(p.head, p.display), h("div", null, who(p.display, p.name), note("Dark mode")), h("span", { class: "s-accent" }, "Accent")), accent = String(s["theme.accent"]);
  box.classList.toggle("black", !!s["theme.amoled"]);
  box.dataset["font"] = String(s["theme.font"]); box.dataset["corners"] = String(s["theme.roundness"]);
  if (s["theme.accentOn"] && /^#[0-9a-f]{6}$/i.test(accent)) box.style.setProperty("--example-color", accent);
  return box;
};
const balance: Scene = (s) => {
  const p = String(s["ui.robuxPrecision"]);
  const text = p === "full" ? "1,234,567" : /^[123]$/.test(p) ? new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: Number(p), roundingMode: "trunc" } as Intl.NumberFormatOptions).format(1_234_567) : "1M+";
  return plate(pair("Robux", text), !!s["ui.robuxExact"] && pair("On hover", "1,234,567 Robux"));
};
const friends: Scene = (s) => plate(h("b", null, "Friends"), h("div", { class: "s-friends" }, OTHERS.map((p, i) => h("div", null, blank(p.display), h("b", null, p.display), s["home.usernames"] ? note(`@${p.name}`) : null, s["home.status"] ? note(["In Studio", "Online", "1 h ago"][i]!) : null))));

/** What a setting shows, by the start of its id. The longest match wins. */
const BY: readonly (readonly [RegExp, Scene, Part?])[] = [
  [/^peek\.groups$/, community, "groups"], [/^peek\./, hoverCard, "friends"], [/^avatar\.wrap$/, avatarTabs], [/^(profile|outfits)\./, wearing],
  [/^servers\.(quick|joinMode|randomButton)$/, joining], [/^servers\.(private|ps)/, privateServer, "servers"], [/^servers\./, servers],
  [/^games\.badge/, badges], [/^playtime\.chip$/, gameStats, "roxtra"], [/^games\./, gameStats], [/^discover\./, gameTile], [/^streamer\./, privacy], [/^bar\./, sidebar],
  [/^search\./, search], [/^item\.insights$/, market], [/^trades\./, trade, "trades"], [/^theme\./, appearance], [/^ui\.robux/, balance, "robux"], [/^home\./, friends, "friends"],
];
export const sceneOf = (id: string): { draw: Scene; part: Part | undefined } | null => { const hit = BY.find(([re]) => re.test(id)); return hit ? { draw: hit[1], part: hit[2] } : null; };
