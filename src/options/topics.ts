import type { IconName } from "../shared/icons";
import type { Opt } from "../shared/settings";

// Keep the original group fragment for the first tab. Activity and Accounts link here directly.
export const topics: { title: string; hint: string; icon: IconName; groups: string[] }[] = [
  { title: "Avatar & outfits", hint: "Previews and the 3D editor", icon: "avatar", groups: ["Avatar"] },
  { title: "Games & servers", hint: "Joining, badges and playtime", icon: "games", groups: ["Games"] },
  { title: "Friends & groups", hint: "Profiles and notifications", icon: "friends", groups: ["Friends", "Groups", "Profiles", "Notifications"] },
  { title: "Items & trading", hint: "Prices, trades and spending", icon: "items", groups: ["Items", "Trading", "Spending", "Roblox Plus"] },
  { title: "Home & appearance", hint: "Layout, themes and ads", icon: "palette", groups: ["Home", "Appearance", "Layout", "Cleanup"] },
  { title: "Accounts & privacy", hint: "Switching and streamer mode", icon: "shield", groups: ["Accounts", "Privacy"] },
  { title: "Search & tools", hint: "Power Search and speed", icon: "bolt", groups: ["Search", "Performance", "Advanced"] },
];

export const sections: Record<string, string[]> = {
  Avatar: ["Profiles & previews", "Avatar editor", "Outfit tools"],
  Games: ["Joining", "Public servers", "Private servers", "Details & playtime", "Badges", "Discover", "Store"],
};

export function sectionOf({ group, id }: Opt): string {
  if (group === "Avatar") {
    if (/^(peek|profile|outfits|banned)\./.test(id)) return "Profiles & previews";
    if (/^aved\.|^avatar\.(wrap|gridMulti|advanced|aved|ugcTester)$/.test(id)) return "Avatar editor";
    return "Outfit tools";
  }
  if (group === "Games") {
    if (/^servers\.(quick|joinMode|randomButton)$/.test(id)) return "Joining";
    if (/^servers\.(ps|private)|^games\.psConfirm$/.test(id)) return "Private servers";
    if (id.startsWith("servers.")) return "Public servers";
    if (id.startsWith("discover.")) return "Discover";
    if (id.startsWith("store.")) return "Store";
    if (/badge/i.test(id)) return "Badges";
    return "Details & playtime";
  }
  return group;
}

export const quick = ["peek.enabled", "servers.enabled", "search.enabled", "theme.amoled", "item.insights", "trades.insights"];
