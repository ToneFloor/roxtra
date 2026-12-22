// The parts of the community page that are there right now, with the names people see. Only reads.
import { HEAD_KEYS, isHome, KEY_RE } from "./layout";

export type LivePart = { readonly key: string; readonly label: string; /** Can be hidden, not moved. */ readonly fixed?: boolean; readonly empty?: boolean };
/** Roblox's own section elements. Anything newer is named by its heading. */
const NAMES: Readonly<Record<string, string>> = {
  "group-announcements": "Announcements", "group-events": "Events", "group-games": "Experiences", "group-experience-servers": "Experience servers",
  "group-forums-discovery": "Top Community Posts", "group-videos": "Videos", "group-payouts": "Payouts", "community-tiers-disclosure-banner": "Community tier notice",
};
const TOP: Readonly<Record<string, readonly [name: string, selector: string]>> = {
  cover: ["Cover photo", ".group-cover-photo-fullwidth"], stats: ["Stats and tools", ".group-profile-header>.profile-insights-container"],
  about: ["Description", ".group-profile-header>.description-container"], cards: ["Owner cards", ".group-profile-header>div:not([class])"],
};
const short = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);

export function topParts(doc: Document = document): LivePart[] {
  return HEAD_KEYS.flatMap((key) => {
    const [name, sel] = TOP[key]!, el = doc.querySelector(sel);
    if (!el) return [];
    const own = key === "cards" ? short(el.querySelector("[data-testid=section-header]")) : "";
    return [{ key, label: own ? `Owner card: ${own}` : name, fixed: key === "cover" }];
  });
}
export function homeParts(doc: Document = document): LivePart[] {
  const tab = isHome(location.hash) ? doc.querySelector(".group-details .tab-content") : null, out = new Map<string, LivePart>();
  for (const child of tab?.children ?? []) {
    const el = child.localName === "ng-container" ? child.firstElementChild : child, key = el?.localName ?? "";
    if (!(el instanceof HTMLElement) || !key.includes("-") || !KEY_RE.test(key) || out.has(key)) continue;
    const empty = !el.offsetHeight && getComputedStyle(el).display !== "none"; // not one the user hid
    if (empty && key === "community-tiers-disclosure-banner") continue; // no notice for this community
    out.set(key, { key, empty, label: NAMES[key] ?? (short(el.querySelector("h2,h3")) || key.replace(/^group-/, "").replaceAll("-", " ")) });
  }
  return [...out.values()];
}
