// Every setting of every area, in one list. Extension pages and the build read this; page scripts must not (it carries every label).
import foundation from "../../features/foundation/settings";
import look from "../../features/look/settings";
import mcp from "../../features/mcp/settings";
import avatar from "../../features/avatar/settings";
import accounts from "../../features/accounts/settings";
import tradesMoney from "../../features/trades-money/settings";
import communities from "../../features/communities/settings";
import servers from "../../features/servers/settings";
import games from "../../features/games/settings";
import catalogBuying from "../../features/catalog-buying/settings";
import items from "../../features/items/settings";
import homeFriends from "../../features/home-friends/settings";
import profile from "../../features/profile/settings";
import discoverChat from "../../features/discover-chat/settings";
import settingsUi from "../../features/settings-ui/settings";
import type { SettingDef } from "./types";

const all = [
  ...foundation, ...look, ...mcp, ...avatar, ...accounts, ...tradesMoney, ...communities, ...servers, ...games, ...catalogBuying, ...items, ...homeFriends, ...profile, ...discoverChat, ...settingsUi,
] as const;

type One = (typeof all)[number];
type Widen<T> = T extends boolean ? boolean : T extends number ? number : string;
export type SettingId = One["id"];
export type SettingValue<K extends SettingId = SettingId> = Widen<Extract<One, { id: K }>["default"]>;
export const SETTINGS: readonly (SettingDef & { readonly id: SettingId })[] = all;
