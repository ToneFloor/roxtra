// Accounts & privacy: what each setting is called on the settings page and in the popup. The area's own words stay searchable (index.ts).
import type { Text } from "./index";

export default {
  // Accounts
  "accounts.enabled": { title: "Account switcher", short: "Open ROXTRA from Switch Accounts. Anyone using your unlocked browser can access saved logins.", does: "Can switch logins" },
  // Privacy
  "streamer.preset": { title: "Streamer mode", short: "Streaming masks all categories below. Recording masks your balance, name, friends and chat. Custom lets you choose.", choices: {streaming: "Streaming", recording: "Recording gameplay", custom: "Custom"} },
  "streamer.p.robux": { title: "Hide your Robux balance", short: "Conceal your balance in the top bar and purchase menus." },
  "streamer.p.ownName": { title: "Hide your name and avatar", short: "Mask your username, display name and picture in Roblox navigation." },
  "streamer.p.friends": { title: "Hide player names and pictures", short: "Mask friend lists, names on server cards and friends on Home. Hide player hover cards." },
  "streamer.p.chat": { title: "Hide chat contents", short: "Mask conversations, names and message text in Roblox chat." },
  "streamer.p.groups": { title: "Hide community names", short: "Mask community names and icons on their pages and in your list. Hide community hover cards." },
  "streamer.p.amounts": { title: "Hide transaction amounts", short: "Mask numbers in your Transactions summary and history." },
  "streamer.p.trades": { title: "Hide trade details", short: "Conceal partners, items and Robux in trade windows and on Trades." },
  "streamer.p.servers": { title: "Hide server links", short: "Mask server IDs, private server rows and invitation links." },
  "streamer.p.personal": { title: "Hide contact and account details", short: "Conceal personal information such as email, phone and birthday in Account Info." },
  "streamer.p.roxtra": { title: "Hide details in ROXTRA panels", short: "Mask sensitive information in spending, trade, friend and playtime tools." },
  "streamer.hotkey": { title: "Streamer mode shortcut", short: "Press Alt + Shift + S to turn your last privacy preset on or off." },
} satisfies Record<string, Text>;
