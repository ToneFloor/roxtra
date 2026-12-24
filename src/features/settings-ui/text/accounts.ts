// Accounts & privacy: what each setting is called on the settings page and in the popup. The area's own words stay searchable (index.ts).
import type { Text } from "./index";

export default {
  // Accounts
  "accounts.enabled": { title: "Account switcher", short: "Open ROXTRA from Switch Accounts. Anyone using your unlocked browser can access saved logins.", does: "Can switch logins" },
  "account.firstAccount": { title: "First account", short: "See in Account info if Roblox counts this as the first account you made." },
  "account.trustedCreator": { title: "Trusted Creator Program", short: "See in Account info if Roblox counts you in its Trusted Creator Program." },
  "account.themeSwitcher": { title: "Theme switch in Account info", short: "Choose the light or dark theme saved on your account. It asks you first.", does: "Changes your Roblox theme" },
  // Privacy
  "presence.offline": { title: "Appear offline", short: "Stop this browser from telling Roblox you are online. In a game you still show as playing. For good: Quick privacy, Who sees me online.", does: "Changes your online status" },
  "presence.studio": { title: "Appear as In Studio", short: "Show you as In Studio while a Roblox page is on your screen. Turns Appear offline off.", does: "Changes your online status" },
  "ui.loginNotice": { title: "Reminder on the login page", short: "A short line above the login form: check the address before you type your password." },
  "streamer.preset": { title: "Streamer mode", short: "Streaming masks all categories below. Recording masks Robux amounts, your name, friends and chat. Custom lets you choose.", choices: {streaming: "Streaming", recording: "Recording gameplay", custom: "Custom"} },
  "streamer.p.robux": { title: "Hide your Robux balance", short: "Conceal your balance in the top bar and purchase menus." },
  "streamer.p.ownName": { title: "Hide your name and avatar", short: "Mask your username, display name and picture in Roblox navigation." },
  "streamer.p.friends": { title: "Hide player names and pictures", short: "Mask friend lists, names on server cards and friends on Home. Hide player hover cards." },
  "streamer.p.chat": { title: "Hide chat contents", short: "Mask conversations, names and message text in Roblox chat." },
  "streamer.p.groups": { title: "Hide community names", short: "Mask community names and icons on their pages and in your list. Hide community hover cards." },
  "streamer.p.amounts": { title: "Hide transaction amounts", short: "Mask numbers on your Transactions page, in the Spending window and in Revenue analytics." },
  "streamer.p.trades": { title: "Hide trade details", short: "Conceal partners, items and Robux in trade windows and on Trades." },
  "streamer.p.servers": { title: "Hide server links", short: "Mask server IDs, private server rows and invitation links." },
  "streamer.p.personal": { title: "Hide contact and account details", short: "Conceal personal information such as email, phone and birthday in Account Info." },
  "streamer.p.roxtra": { title: "Hide details in ROXTRA tools", short: "Mask sensitive information in spending, trade, friend and playtime tools." },
  "streamer.hotkey": { title: "Streamer mode shortcut", short: "Press Alt + Shift + S to turn your last privacy preset on or off." },
} satisfies Record<string, Text>;
