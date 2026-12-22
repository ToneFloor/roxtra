// roxtra_experience_media: the icon, the thumbnails of the game's page, and those of the Home page.
import type { Fetch } from "../../worker/roblox";
import { type Obj, qs } from "../../worker/value";
import { cursor, ids, text } from "../args";
import { idOf, req, type Tools } from "../kit";
import { AP, GI, langOf, limit, nameId, nameIds, objectAt, read, upload, write } from "./plan";

const u = (p: Obj): number => idOf(p, "universeId");
/** Pictures belong to a language; without one it is the game's own. */
const language = async (p: Obj, f: Fetch): Promise<string> => p.languageCode === undefined ? langOf((await objectAt(`${GI}/source-language/games/${u(p)}`, f)).languageCode, "the game's source language") : langOf(p.languageCode);
const pictures = async (p: Obj, f: Fetch): Promise<string> => `${GI}/game-thumbnails/games/${u(p)}/language-codes/${await language(p, f)}/images`;
const home = (p: Obj): string => `${AP}/thumbnail-personalization-api/v1/universes/${u(p)}`;

export const media: Tools[string] = {
  icon_get: read((p) => `${GI}/game-icon/games/${u(p)}`),
  icon_set: write(async (p, f) => { const Files = upload(p); return { method: "POST", url: `${GI}/game-icon/games/${u(p)}/language-codes/${await language(p, f)}`, form: { Files } }; }),
  thumbnails: read((p) => `${GI}/game-thumbnails/games/${u(p)}/images`),
  thumbnail_upload: write((p) => ({ method: "POST", form: { Files: upload(p) },
    url: p.languageCode === undefined ? `https://publish.roblox.com/v1/games/${u(p)}/thumbnail/image` : `${GI}/game-thumbnails/games/${u(p)}/language-codes/${langOf(p.languageCode)}/image` })),
  thumbnail_delete: write(async (p, f) => { const image = idOf(p, "imageId"); return req("DELETE", `${await pictures(p, f)}/${image}`); }),
  thumbnails_order: write(async (p, f) => { const mediaAssetIds = ids(p, "imageIds", 50); return req("POST", `${await pictures(p, f)}/order`, { mediaAssetIds }); }),
  home_list: read((p) => `${home(p)}/thumbnails${qs({ limit: limit(p), nextCursor: cursor(p) })}`),
  /** Roblox works on it afterwards: home_status reads the operations it names. */
  home_upload: write((p) => ({ method: "POST", url: `${home(p)}/thumbnails/uploads`, form: { files: upload(p) } })),
  home_status: read((p) => `${home(p)}/thumbnails/uploads/status${qs({ operationIds: nameIds(p, "operationIds").join(",") })}`),
  home_personalization: read((p) => `${home(p)}/personalization${qs({ status: text(p, "status", 40), limit: limit(p), cursor: cursor(p) })}`),
  home_personalize: write((p) => {
    const homepageThumbnailIds = nameIds(p, "homepageThumbnailIds");
    return p.personalizationId === undefined ? req("POST", `${home(p)}/personalization/create`, { homepageThumbnailIds }) : req("POST", `${home(p)}/personalization/update`, { homepageThumbnailIds, id: nameId(p, "personalizationId") });
  }),
  home_delete: write((p) => req("DELETE", `${home(p)}/thumbnails${qs({ homepageThumbnailIds: nameIds(p, "homepageThumbnailIds").join(",") })}`)),
};
