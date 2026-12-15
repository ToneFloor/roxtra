// Labels and settings-registry entries for Streamer mode. Kept apart from the selector lists (src/shared/streamer.ts)
// so every content bundle that imports the settings registry does not also carry ~5 KB of selectors.
import type { Opt } from "./settings";

export type PartId =
  | "robux" | "ownName" | "friends" | "chat" | "groups" | "amounts" | "trades" | "servers" | "personal" | "roxtra";

export const PART_META: { id: PartId; label: string; desc: string }[] = [
  { id: "robux", label: "Robux balance",
    desc: "Your Robux in the top bar and the Buy Robux menu, the balance line in purchase pop-ups, and community funds." },
  { id: "ownName", label: "Your username and display name",
    desc: "Your name and avatar in the top bar, the account menu, the sidebar and the Home greeting." },
  { id: "friends", label: "Friends' names and avatars",
    desc: "The Home friends row, friend lists and other player cards (names, avatars, what they are playing)." },
  { id: "chat", label: "Chat contents",
    desc: "The Roblox chat window: conversations, names and message text." },
  { id: "groups", label: "Community (group) names",
    desc: "Community name and icon on community pages, and the communities lists on profiles and the Communities page." },
  { id: "amounts", label: "Transaction amounts",
    desc: "The summary and table on your Transactions page." },
  { id: "trades", label: "Trade contents",
    desc: "Items, Robux and trade partners on the Trades page and in trade windows." },
  { id: "servers", label: "Server IDs and join links",
    desc: "Server ids, private server rows and private server link boxes on game pages." },
  { id: "personal", label: "Email, phone and birthday",
    desc: "The values on the Account Info settings page (email, phone, username, birthday)." },
  { id: "roxtra", label: "Roxtra's own panels",
    desc: "Spending, trades, friend tools, playtime chip, the \"friends since\" and notes card, and community funds. The buttons stay visible." },
];

/** Settings key of a part's toggle, used by the Custom preset. */
export const partKey = (id: PartId) => `streamer.p.${id}`;

/** Settings-registry entries (group "Privacy"), generated from PART_META so the options page and the CSS cannot drift. */
export function streamerOptions(): Opt[] {
  return [
    { id: "streamer.preset", group: "Privacy", type: "select", default: "off", label: "Streamer mode",
      desc: "Blurs or hides personal details on Roblox pages while you stream, record or share your screen. Pure CSS: it runs before the page paints, costs nothing, and hovering never reveals anything. While it is on, a red \"Streamer mode\" button sits at the bottom of the page; click it to switch off. Streaming hides everything below; Recording gameplay hides balance, your name, friends and chat; Custom hides exactly the parts ticked below.",
      choices: [{ value: "off", label: "Off" }, { value: "streaming", label: "Streaming (hide everything)" },
        { value: "recording", label: "Recording gameplay (balance, names, chat)" }, { value: "custom", label: "Custom (choose below)" }] },
    ...PART_META.map((p): Opt => ({ id: partKey(p.id), group: "Privacy", type: "toggle", default: true, parent: "streamer.preset", parentValue: "custom",
      label: `Custom: ${p.label}`, desc: p.desc + " Used only when Streamer mode is set to Custom." })),
    { id: "streamer.hotkey", group: "Privacy", type: "toggle", default: true, label: "Shortcut Alt+Shift+S",
      desc: "Switches Streamer mode on (your last preset, or Streaming) and off from any Roblox page." },
  ];
}
