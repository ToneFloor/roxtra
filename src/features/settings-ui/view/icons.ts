// Line icons the kit does not have, 24x24, same weight.
import type { IconPath } from "../../../ui/api";
import { iHanger, iPalette, iPeople, iPerson, iSearch, iServer, iShield } from "../../../ui/icons";
import type { Icon } from "../sections";

const o = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
export const iSliders: IconPath = `M4 8h7M17 8h3M4 16h3M13 16h7${o(14, 8, 2.5)}${o(10, 16, 2.5)}`;
export const iBox: IconPath = "M4.5 8L12 4l7.5 4v8L12 20l-7.5-4zM4.5 8l7.5 4 7.5-4M12 12v8";
export const iSpark: IconPath = "M12 4l1.9 5.1L19 11l-5.1 1.9L12 18l-1.9-5.1L5 11l5.1-1.9zM18.5 16v4M16.5 18h4";
const iGame: IconPath = `M8 7h8a5 5 0 0 1 5 5v2.5a2.8 2.8 0 0 1-5 1.7L14.8 15H9.2L8 16.2a2.8 2.8 0 0 1-5-1.7V12a5 5 0 0 1 5-5zM8 9.5v4M6 11.5h4${o(16, 11.5, 0.6)}`;
const iHome: IconPath = "M4.5 11L12 4.5l7.5 6.5M6.5 9.5v10h11v-10M10 19.5v-5h4v5";
const iTag: IconPath = `M4.5 5.5a1 1 0 0 1 1-1h6l8 8a1.4 1.4 0 0 1 0 2l-5 5a1.4 1.4 0 0 1-2 0l-8-8z${o(8.5, 8.5, 0.7)}`;
const iSwap: IconPath = "M4.5 8.5h14M15 5l3.5 3.5L15 12M19.5 15.5h-14M9 12l-3.5 3.5L9 19";

export const SECTION_ICON: Readonly<Record<Icon, IconPath>> = { home: iHome, person: iPerson, game: iGame, server: iServer, shirt: iHanger, tag: iTag, swap: iSwap, people: iPeople, brush: iPalette, shield: iShield, search: iSearch };
