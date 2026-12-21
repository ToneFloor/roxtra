// roxtra_localization and roxtra_experience_comms (translate_text and notify_user use the user's key in the helper).
import { isObj, type Obj, qs } from "../../worker/value";
import { cursor, oneOf, text, wordId } from "../args";
import { get, idOf, req, stop, type Tools, wrong } from "../kit";
import { AP, fields, flag, GI, langOf, limit, lookup, nameId, objectAt, read, write } from "./plan";

const game = (p: Obj): number => idOf(p, "universeId"), languages = (p: Obj): string => `${GI}/supported-languages/games/${game(p)}`;
const table = (p: Obj): string => `https://localizationtables.roblox.com/v1/localization-table/tables/${wordId(p, "tableId")}`;
const codes = (p: Obj, key: string): string[] => p[key] === undefined ? [] : Array.isArray(p[key]) && p[key].length <= 100 ? p[key].map((x) => langOf(x, key)) : wrong(`${key} must be a list of language codes.`);
const KIND = { badge: "badges", game_pass: "game-passes", developer_product: "developer-products" } as const;

export const localization: Tools[string] = {
  languages: read(languages),
  set_languages: write((p) => {
    const row = (remove: boolean) => (languageCode: string) => ({ languageCodeType: /[-_]/.test(languageCode) ? "Locale" : "Language", languageCode, delete: remove }); // pt-br is a locale, pt a language
    const body = [...codes(p, "add").map(row(false)), ...codes(p, "remove").map(row(true))];
    return body.length ? req("PATCH", languages(p), body) : wrong("Give add and/or remove (language codes).");
  }),
  source_language: read((p) => `${GI}/source-language/games/${game(p)}`),
  source_language_set: write((p) => req("PATCH", `${GI}/source-language/games/${game(p)}${qs({ languageCode: langOf(p.languageCode) })}`)),
  name_description: read((p) => `${GI}/name-description/games/${game(p)}`),
  name_description_set: write((p) => {
    const languageCode = langOf(p.languageCode);
    const data = [...(p.name === undefined ? [] : [{ name: text(p, "name", 100, 0), updateType: "Name", languageCode }]), ...(p.description === undefined ? [] : [{ description: text(p, "description", 4000, 0), updateType: "Description", languageCode }])];
    return data.length ? req("PATCH", `${GI}/name-description/games/${game(p)}`, { data }) : wrong("Give name and/or description.");
  }),
  auto_status: read((p) => `${languages(p)}/automatic-translation-status`),
  auto_set: write((p) => req("PATCH", `${languages(p)}/languages/${langOf(p.languageCode)}/automatic-translation-status`, flag(p, "enabled"))),
  table_get: read((p) => `${table(p)}/entries${qs({ cursor: cursor(p), gameId: p.universeId === undefined ? undefined : game(p) })}`),
  /** Only these entries change. One with delete:true is removed. */
  table_update: write((p) => Array.isArray(p.entries) && p.entries.length > 0 && p.entries.length <= 500 && p.entries.every(isObj)
    ? req("PATCH", table(p) + qs({ gameId: p.universeId === undefined ? undefined : game(p) }), { entries: p.entries }) : wrong("entries must be a list of 1-500 entry objects ({identifier, translations, metadata?, delete?}).")),
  async localized_media(p, f) {
    const kind = KIND[oneOf(p, "kind", ["badge", "game_pass", "developer_product"])], id = idOf(p, "id"), nameDescription = await get(`${GI}/${kind}/${id}/name-description`, f);
    return { nameDescription, ...(kind === "badges" ? { icons: await objectAt(`${GI}/badges/${id}/icons`, f) } : {}) };
  },
};

const NOTE = `${AP}/notifications/v1/developer-configuration`, NEWS = `${AP}/game-update-notifications/v1`, EVENTS = `${AP}/virtual-events/v3`;
const EVENT = ["title", "subtitle", "description", "tagline", "startTime", "endTime", "visibility", "groupId", "placeId", "categories", "thumbnails", "scheduledConfigs", "featuringStatus"];
const note = (p: Obj): Obj => ({ name: text(p, "name", 200, 0), content: text(p, "content", 500, 0) });
export const comms: Tools[string] = {
  templates: read((p) => `${NOTE}/experience-notifications-list${qs({ UniverseId: game(p), Count: limit(p, 100, 50), Cursor: cursor(p) })}`),
  template_create: write((p) => req("POST", `${NOTE}/create-notification`, { ...note(p), universeId: game(p) })),
  template_update: write((p) => req("POST", `${NOTE}/update-notification`, { id: nameId(p, "templateId"), ...note(p) })),
  template_archive: write((p) => req("POST", `${NOTE}/archive-notification`, { id: nameId(p, "templateId") })),
  update_history: read((p) => `${NEWS}/history/${game(p)}`),
  update_filter: lookup((p) => req("POST", `${NEWS}/filter`, text(p, "text", 1000, 0))),
  /** Roblox's filter first: players never get an update full of hashes. */
  update_publish: write(async (p, f) => {
    const words = text(p, "text", 1000, 0), url = `${NEWS}/publish/${game(p)}`, filter = await get(`${NEWS}/filter`, f, { method: "POST", body: words });
    if (!isObj(filter) || filter.isFiltered !== false) stop("filtered", "Roblox's filter changed this text. Nothing was published: reword it and retry.", filter);
    return { ...req("POST", url, words), quote: { filter } };
  }),
  events: read((p) => `${EVENTS}/universes/${game(p)}/game-events${qs({ pageSize: limit(p), pageToken: cursor(p) })}`),
  event_create: write((p) => req("POST", `${EVENTS}/universes/${game(p)}/game-events`, fields(p, EVENT, "event"))),
  event_update: write((p) => req("PATCH", `${EVENTS}/game-events/${wordId(p, "eventId")}`, fields(p, EVENT, "event"))),
  event_delete: write((p) => req("DELETE", `${EVENTS}/game-events/${wordId(p, "eventId")}`)),
};
