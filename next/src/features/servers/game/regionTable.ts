// Which city a Roblox game server is near. Bundled: no request, nothing guessed; what is not here is "Unknown".
// Every line has a source in docs/port/specs/server-region.md, "City table: sources" (DevForum 3094401, checked 2026-12-15; its author rounds
// to the nearest big city). Left out on purpose: 128.116.95, which that source says is wrongly listed as Dallas.
export type Place = { city: string; country: string; cc: string };
export type RegionView = { known: boolean; place: Place | null; label: string; flag: string };

const COUNTRY: Record<string, string> = { US: "United States", GB: "United Kingdom", NL: "Netherlands", FR: "France", DE: "Germany", PL: "Poland", IN: "India", JP: "Japan", SG: "Singapore", AU: "Australia", HK: "Hong Kong" };
/** Third number of 128.116.x, or a whole prefix. */
const CITIES = "Seattle US 115|Los Angeles US 116 1 63|Chicago US 101 48|Atlanta US 22 99|Miami US 45 127|Ashburn US 102 53|New York US 32|London GB 33 119|Amsterdam NL 21|Paris FR 4 122|Frankfurt DE 5 44 123|Warsaw PL 31 124|Mumbai IN 104|Tokyo JP 55 120|Singapore SG 50 97|Sydney AU 51|Hong Kong HK 30 118|San Jose US 117 209.206.42 209.206.43";
export const PREFIX_TABLE: ReadonlyMap<string, Place> = new Map(CITIES.split("|").flatMap((line) => {
  const [, city = "", cc = "", nets = ""] = /^(.+) ([A-Z]{2}) ([\d. ]+)$/.exec(line) ?? [], place = { city, country: COUNTRY[cc] ?? "", cc };
  return nets.split(" ").map((n) => [n.includes(".") ? n : `128.116.${n}`, place] as const);
}));
/** Empty on purpose: no public source says which place a data centre number is. Add one only with its source. */
export const DATACENTER_TABLE: ReadonlyMap<number, Place> = new Map();

/** "128.116.115.7" is in "128.116.115"; null: not a plain IPv4 address. */
export function prefix24(ip: unknown): string | null {
  const parts = typeof ip === "string" && /^\d{1,3}(\.\d{1,3}){3}$/.test(ip.trim()) ? ip.trim().split(".").map(Number) : [];
  return parts.length && parts.every((n) => n < 256) ? parts.slice(0, 3).join(".") : null;
}
export const flagEmoji = (cc: string): string => /^[a-z]{2}$/i.test(cc) ? String.fromCodePoint(...[...cc.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0))) : "";
export function findPlace(dataCenterId: number | null, ...addresses: (string | null | undefined)[]): Place | null {
  return DATACENTER_TABLE.get(dataCenterId ?? -1) ?? addresses.map((a) => PREFIX_TABLE.get(prefix24(a) ?? "")).find((p) => p) ?? null;
}
export const viewPlace = (place: Place | null, dataCenterId: number | null): RegionView => place
  ? { known: true, place, label: `${place.city}, ${place.country}`, flag: flagEmoji(place.cc) }
  : { known: false, place, label: dataCenterId === null ? "Unknown" : `Unknown (data centre ${dataCenterId})`, flag: "" };
export const lookupRegion = (dataCenterId: number | null, ...addresses: (string | null | undefined)[]): RegionView => viewPlace(findPlace(dataCenterId, ...addresses), dataCenterId);
