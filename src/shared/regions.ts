// Bundled, offline city/country lookup for Roblox game servers. No network, no backend.
// EVERY entry below is tied to a source in docs/port/specs/server-region.md (section "City table: sources").
// Anything not listed shows "Unknown (data centre <id>)": the table is never guessed or filled from an IP geolocation service.

export type Place = { city: string; country: string; cc: string };
export type RegionView = { known: boolean; place: Place | null; label: string; flag: string };

const P = (city: string, country: string, cc: string): Place => ({ city, country, cc });

// ── IPv4 /24 prefixes of Roblox game servers (AS22697, 128.116.0.0/17 and 209.206.42.0/23) ──
// Source A: DevForum "[Roblox Server Region] A list of Roblox IP ranges and its location ..." by GoodNameOnly, posted 2024-07-30
//   https://devforum.roblox.com/t/3094401 (checked 2026-12-15 through the forum's own JSON; the author rounds each range to the nearest big city,
//   so the label is "near this city", not a street address). It supersedes the 2022 list (source B), whose geo-IP labels the author corrected.
// Source B (corroboration only, same ranges): "All ROBLOX server IPs and ranges", https://devforum.roblox.com/t/1802411 (2022-05-23): agrees on
//   128.116.51 Sydney and 209.206.42/43 San Jose.
// Left out on purpose: 128.116.95.0/24 (listed as Dallas by source A, whose own text says the "Dallas" geo-IP label is wrong for many ranges).
const LA = P("Los Angeles", "United States", "US"), CHI = P("Chicago", "United States", "US"), ATL = P("Atlanta", "United States", "US"),
  MIA = P("Miami", "United States", "US"), ASH = P("Ashburn", "United States", "US"), NYC = P("New York", "United States", "US"),
  SJC = P("San Jose", "United States", "US"), SEA = P("Seattle", "United States", "US"), LON = P("London", "United Kingdom", "GB"),
  AMS = P("Amsterdam", "Netherlands", "NL"), PAR = P("Paris", "France", "FR"), FRA = P("Frankfurt", "Germany", "DE"),
  WAW = P("Warsaw", "Poland", "PL"), BOM = P("Mumbai", "India", "IN"), TYO = P("Tokyo", "Japan", "JP"), SIN = P("Singapore", "Singapore", "SG"),
  SYD = P("Sydney", "Australia", "AU"), HKG = P("Hong Kong", "Hong Kong", "HK");

const GROUPS: [Place, string[]][] = [
  [SEA, ["128.116.115"]],
  [LA, ["128.116.116", "128.116.1", "128.116.63"]],
  [CHI, ["128.116.101", "128.116.48"]],
  [ATL, ["128.116.22", "128.116.99"]],
  [MIA, ["128.116.45", "128.116.127"]],
  [ASH, ["128.116.102", "128.116.53"]],
  [NYC, ["128.116.32"]],
  [LON, ["128.116.33", "128.116.119"]],
  [AMS, ["128.116.21"]],
  [PAR, ["128.116.4", "128.116.122"]],
  [FRA, ["128.116.5", "128.116.44", "128.116.123"]],
  [WAW, ["128.116.31", "128.116.124"]],
  [BOM, ["128.116.104"]],
  [TYO, ["128.116.55", "128.116.120"]],
  [SIN, ["128.116.50", "128.116.97"]],
  [SYD, ["128.116.51"]],
  [HKG, ["128.116.30", "128.116.118"]], // source A marks Hong Kong "Decommissioned?": harmless, a range with no servers is never looked up
  [SJC, ["128.116.117", "209.206.42", "209.206.43"]],
];
export const PREFIX_TABLE: ReadonlyMap<string, Place> = new Map(GROUPS.flatMap(([pl, ps]) => ps.map((p) => [p, pl] as const)));

// ── DataCenterId -> place ──
// No public source ties Roblox's numeric DataCenterId to a place (searched 2026-12-15, see the spec). The table is therefore EMPTY on purpose;
// add an entry only together with a source line in the spec.
export const DATACENTER_TABLE: ReadonlyMap<number, Place> = new Map<number, Place>();

/** "128.116.115.7" -> "128.116.115"; anything that is not a plain dotted IPv4 -> null. */
export function prefix24(ip: unknown): string | null {
  if (typeof ip !== "string") return null;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip.trim());
  if (!m || m.slice(1).some((o) => Number(o) > 255)) return null;
  return `${Number(m[1])}.${Number(m[2])}.${Number(m[3])}`;
}

/** Regional-indicator flag emoji for an ISO 3166-1 alpha-2 code ("" for anything else). */
export function flagEmoji(cc: string): string {
  return /^[A-Za-z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65)) : "";
}

/** Place for a server: the DataCenterId table first, then the /24 prefix of any given address. null = not in the bundled table. */
export function findPlace(dataCenterId: number | null, ...addresses: (string | null | undefined)[]): Place | null {
  if (dataCenterId != null && DATACENTER_TABLE.has(dataCenterId)) return DATACENTER_TABLE.get(dataCenterId)!;
  for (const a of addresses) {
    const k = prefix24(a);
    if (k && PREFIX_TABLE.has(k)) return PREFIX_TABLE.get(k)!;
  }
  return null;
}

export function viewPlace(place: Place | null, dataCenterId: number | null): RegionView {
  if (place) return { known: true, place, label: `${place.city}, ${place.country}`, flag: flagEmoji(place.cc) };
  return { known: false, place: null, label: dataCenterId != null ? `Unknown (data centre ${dataCenterId})` : "Unknown", flag: "" };
}

export const lookupRegion = (dataCenterId: number | null, ...addresses: (string | null | undefined)[]): RegionView =>
  viewPlace(findPlace(dataCenterId, ...addresses), dataCenterId);
