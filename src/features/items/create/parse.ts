// What the create.roblox.com features read from addresses, table cells and files. No page, no request.
import { posId } from "../parse.shared";

/** Roblox's row of buttons on a store page. It has two such pages, both seen in December 2026: the new one first, then the one it shows without a login. */
export const BUTTONS = '[data-testid="asset-details-header-buttons"],[data-testid="assetButtonsTestId"] > *';
/** Roblox's box for "We couldn't find the page". */
export const MISSING = '[data-testid="errorPage"]';
export const storeAsset = (path: string): number | null => posId(/^\/store\/asset\/(\d{1,20})(?:\/|$)/.exec(path)?.[1]);

/** The place, never the experience in front of it. */
export const historyPlace = (path: string): number | null => posId(/^\/dashboard\/creations\/experiences\/\d+\/places\/(\d{1,20})\/(?:[^/]+\/)*version-history(?:\/|$)/.exec(path)?.[1]);
const MONTH = /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
/** A number, "v" or "version" before it, at most one word after it ("12 Published"). A date or "3 days ago" is not a version: a wrong one is worse than none. */
export function versionOf(cell: string): number | null {
  const [, digits = "", word = ""] = /^(?:v(?:ersion)?\s*)?(\d+|\d{1,3}(?:,\d{3})+)(?:\s+([^\s\d]+))?$/i.exec(cell.trim()) ?? [], plain = digits.replaceAll(",", "");
  return plain.length > 9 || MONTH.test(word) ? null : posId(plain);
}
