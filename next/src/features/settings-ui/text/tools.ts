// Search & tools: what each setting is called on the settings page and in the popup. The area's own words stay searchable (index.ts).
import type { Text } from "./index";

export default {
  // Search
  "search.enabled": { title: "Power Search", short: "Find games, players, items and communities in one search window." },
  "search.shortcut": { title: "Keyboard shortcut", short: "Choose the keys that open Power Search anywhere on Roblox." },
  "search.button": { title: "Search button", short: "Add a magnifying glass beside Roblox’s search box. Without it, press Ctrl+K or choose “Open in Power Search” under Roblox’s suggestions." },
  "search.users": { title: "Players", short: "Include players in results. Start with @ to search only for people." },
  "search.games": { title: "Games", short: "Add game results. Start with # to search only for games." },
  "search.items": { title: "Marketplace items", short: "Find items and bundles with creator names and prices. Start with $ to limit results to items." },
  "search.groups": { title: "Communities", short: "Find communities by name and see their member counts. Start with & to search only communities." },
  "search.mygames": { title: "Your creations", short: "Start with ~ to find games created by you or your communities." },
  "search.docs": { title: "Creator documentation", short: "Start with / to search Roblox’s developer guides and reference pages." },
  "search.devforum": { title: "Developer Forum", short: "Start with ? to look for discussions on the Roblox Developer Forum." },
  "search.local": { title: "Pages, bookmarks and recent items", short: "Include shortcuts and recently viewed items stored on this device." },
  "search.history": { title: "Recent searches", short: "Keep your last 50 searches on this device. Type “> clear” in Power Search to remove them." },
  "search.navSuggest": { title: "Suggestions in Roblox search", short: "Show matching results with pictures while you type in Roblox’s usual search box." },
  "search.navPower": { title: "Continue in Power Search", short: "With Power Search on, open the same query from the bottom of Roblox’s suggestions." },
  "search.bannedUsers": { title: "Find unavailable players", short: "Include banned players in People results when an exact username or ID matches." },
  "ui.contextMenu": { title: "Copy IDs and clean links", short: "Right-click a Roblox link to copy its ID or a link without extra tracking information." },
  "ui.richLinks": { title: "Names on pasted links", short: "Show the picture and name behind a Roblox link in a description." },
  // Performance
  "ui.smoothMotion": { title: "Smoother animations", short: "Add motion to menus, game pictures and buttons. Reduce animations takes priority." },
  "perf.reduceMotion": { title: "Reduce animations", short: "Turn off transitions and animations across Roblox, including smoother transitions." },
  "perf.skipOffscreen": { title: "Render visible sections first", short: "Wait to draw off-screen sections of long pages until you scroll near them." },
  "perf.lighter": { title: "Use fewer visual effects", short: "Remove blur, stop decorative loops and pause idle 3D previews to reduce the work your browser does." },
  // Advanced
  "settings.inRoblox": { title: "Roxtra in Roblox settings", short: "Switch between Roblox and Roxtra settings and search both. Account actions and custom CSS stay on the full settings page." },
  "settings.gearItem": { title: "Settings shortcut", short: "Add a direct link to ROXTRA settings below Settings in Roblox’s gear menu." },
  "adv.customCss": { title: "Custom CSS", short: "Use your own CSS to change how Roblox pages look in this browser." },
} satisfies Record<string, Text>;
