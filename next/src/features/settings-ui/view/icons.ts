// Line icons the kit does not have, 24x24, same weight.
import type { IconPath } from "../../../ui/api";
import type { TopicIcon } from "../model";

const o = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
export const iUp: IconPath = "M7 14l5-5 5 5";
export const iSliders: IconPath = `M4 8h7M17 8h3M4 16h3M13 16h7${o(14, 8, 2.5)}${o(10, 16, 2.5)}`;
export const iHistory: IconPath = "M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9M4.5 4.5V9H9M12 8v4.5l3 1.8";
export const iBox: IconPath = "M4.5 8L12 4l7.5 4v8L12 20l-7.5-4zM4.5 8l7.5 4 7.5-4M12 12v8";
export const iGame: IconPath = `M8 7h8a5 5 0 0 1 5 5v2.5a2.8 2.8 0 0 1-5 1.7L14.8 15H9.2L8 16.2a2.8 2.8 0 0 1-5-1.7V12a5 5 0 0 1 5-5zM8 9.5v4M6 11.5h4${o(16, 11.5, 0.6)}`;
export const iOut: IconPath = "M10 6H6.5A1.5 1.5 0 0 0 5 7.5v10A1.5 1.5 0 0 0 6.5 19h10a1.5 1.5 0 0 0 1.5-1.5V14M13.5 5H19v5.5M19 5l-8 8";
export const iRight: IconPath = "M10 7l5 5-5 5";

import { iBolt, iLock, iPalette, iPeople, iPerson } from "../../../ui";
export const TOPIC_ICON: Readonly<Record<TopicIcon, IconPath>> = { avatar: iPerson, games: iGame, people: iPeople, items: iBox, look: iPalette, privacy: iLock, tools: iBolt };
