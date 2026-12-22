// The settings with an example. On its own because the list needs it before the examples are loaded.
const p = (prefix: string, names: string) => names.split(" ").map((n) => `${prefix}.${n}`);
export const PREVIEWS: readonly string[] = [
  ...p("peek", "enabled delay outfits groups"), "avatar.wrap", ...p("profile", "wearing prices copyOutfit viewOutfits"), "outfits.cost",
  ...p("servers", "quick joinMode randomButton private psQuick psRegen psFriends enabled health region"),
  "playtime.chip", ...p("games", "overview statTips updatedAgo badges badgeSort badgeDate badgeOwnership"),
  ...p("discover", "tileButtons tilePlay tilePlaylist tileHide tileRandom tileInfo tileServers tileFriends"),
  "streamer.preset", ...p("streamer.p", "robux ownName friends chat groups amounts trades servers personal roxtra"),
  ...p("bar", "sidebarTiny sidebarToggle sidebarHidden sidebarPinned"), ...p("search", "enabled users games items groups navSuggest navPower"),
  "item.insights", ...p("trades", "insights fairBand valueBasis rolimons"), ...p("theme", "amoled accentOn accent roundness font"),
  ...p("ui", "robuxPrecision robuxExact"), ...p("home", "usernames status"),
];
