// roxtra_experience and the browser's part of roxtra_places (publish, rollback and instances use the user's key in the helper).
import { type Obj, posInt, qs } from "../../worker/value";
import { ids, single } from "../args";
import { get, idOf, req, type Tools, wrong } from "../kit";
import { AP, DV, fields, flag, guard, livePrice, objectAt, placeIn, price, read, write } from "./plan";

/** What Roblox's settings address takes. The paid access price in real money is left out: there is no live price to check it against. */
const GAME = ["allowPrivateServers", "privateServerPrice", "name", "description", "promotionalText", "universeAvatarType", "universeAnimationType", "universeCollisionType", "universeJointPositioningType", "engineAvatarSettings",
  "isArchived", "isFriendsOnly", "genre", "playableDevices", "isForSale", "price", "universeAvatarAssetOverrides", "universeAvatarMinScales", "universeAvatarMaxScales", "studioAccessToApisAllowed", "permissions", "optInRegions",
  "optOutRegions", "isMeshTextureApiAccessAllowed", "isRewardedOnDemandAdsAllowed", "audiences", "demoModeEnabled"];
const PLACE = ["name", "description", "maxPlayerCount", "socialSlotType", "customSocialSlotsCount", "allowCopying", "allowedGearTypes", "isAllGenresAllowed"];
const RULES = `${AP}/experience-guidelines-service/v1beta1`;
const at = (p: Obj, path = ""): string => `${DV}/v1/universes/${idOf(p, "universeId")}${path}`;
const start = (p: Obj): string => `${AP}/matchmaking-api/v1/matchmaking/universe/${idOf(p, "universeId")}/start-place`;

export const experience: Tools[string] = {
  async get(p, f) { const universe = await get(at(p), f); return { universe, configuration: await objectAt(at(p, "/configuration"), f) }; },
  update: write(async (p, f) => {
    const url = at(p, "/configuration"), s = fields(p, GAME), priced = (["privateServerPrice", "price"] as const).filter((k) => s[k] !== undefined), [key] = priced;
    if (priced.length > 1) wrong("Change privateServerPrice and price in separate calls (each needs its own expectedPrice).");
    const r = req("PATCH", url.replace("/v1/", "/v2/"), s);
    if (!key) return r;
    // these are live revenue: the chat must know the price it replaces
    const newPrice = price(s, key), live = await objectAt(url, f), onSale = key === "price" ? live.isForSale : live.allowPrivateServers === false ? false : undefined;
    return { ...r, quote: { field: key, newPrice, ...guard(livePrice(live, key, onSale), p, key) } };
  }),
  place_update: write(async (p, f) => { const body = fields(p, PLACE); return req("PATCH", `${DV}/v2/places/${await placeIn(p, f)}`, body); }),
  activate: write((p) => req("POST", at(p, "/activate"))),
  deactivate: write((p) => req("POST", at(p, "/deactivate"))),
  eligibility: read((p) => p.universeId === undefined ? `${DV}/v1/universes/user-public-publish-eligibility` : at(p, "/activation-eligibility")),
  playability: read((p) => { single(p, "universeId", "universeIds"); return `https://games.roblox.com/v1/games/multiget-playability-status${qs({ universeIds: (p.universeIds === undefined ? [idOf(p, "universeId")] : ids(p, "universeIds", 50)).join(",") })}`; }),
  start_place_get: read(start),
  /** With placeId it is set; with only enabled it is switched on or off. */
  start_place_set: write((p) => {
    single(p, "placeId", "enabled");
    return p.placeId === undefined ? req("PATCH", start(p), { enabled: flag(p, "enabled") })
      : req("POST", start(p), { newPlayerPlaceId: idOf(p, "placeId"), ...(p.dataStoreLocation === undefined ? {} : { dataStoreLocation: fields(p, ["dataStoreName", "scope", "keyTemplate", "valuePath"], "dataStoreLocation") }) });
  }),
  start_place_clear: write((p) => req("DELETE", start(p))),
  rating_submit: write((p) => req("POST", `${RULES}/simplified-rating/submit`, { universeId: idOf(p, "universeId") })),
  age_restriction: read((p) => `${RULES}/creator-controls-age-restriction/${idOf(p, "universeId")}`),
  age_restriction_set: write((p) => {
    const universeId = idOf(p, "universeId"), minimumAge = p.minimumAge;
    if (minimumAge !== 0 && (posInt(minimumAge) ?? 100) > 99) wrong("minimumAge must be an age from 0 to 99.");
    return req("POST", `${RULES}/creator-controls-age-restriction/${universeId}`, { universeId, ageRestriction: { minimumAge } });
  }),
  geo_restriction: read((p) => `${RULES}/creator-controls-geo-restriction/${idOf(p, "universeId")}`),
  geo_restriction_set: write((p) => {
    const universeId = idOf(p, "universeId"), restrictedCountries = p.restrictedCountries;
    if (!Array.isArray(restrictedCountries) || restrictedCountries.length > 300 || !restrictedCountries.every((x) => typeof x === "string" && /^[a-z]{2}$/i.test(x))) wrong("restrictedCountries must be a list of 2-letter country codes ([] lifts every restriction).");
    return req("POST", `${RULES}/creator-controls-geo-restriction/${universeId}`, { universeId, geoRestriction: { restrictedCountries } });
  }),
  templates: read(() => `${DV}/v1/gametemplates`),
  create: write((p) => req("POST", `${AP}/universes/v1/universes/create${qs({ groupId: p.groupId === undefined ? undefined : idOf(p, "groupId") })}`, { templatePlaceId: idOf(p, "templatePlaceId"), ...(p.isPublish === undefined ? {} : { isPublish: flag(p, "isPublish") }) })),
  add_place: write((p) => req("POST", `${AP}/universes/v1/user/universes/${idOf(p, "universeId")}/places`, { templatePlaceId: idOf(p, "templatePlaceId") })),
};
export const places: Tools[string] = {
  revert: write(async (p, f) => { const assetVersionNumber = idOf(p, "versionNumber"); return req("POST", `${DV}/v1/assets/${await placeIn(p, f)}/revert-version${qs({ assetVersionNumber })}`); }),
};
