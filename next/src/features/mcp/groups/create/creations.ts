// roxtra_creations: what the account or a community made, in lists and folders; bundles; rejected items and appeals.
import { type Action, get, type Req, req, type Tools, wrong } from "../kit";
import { clampLimit, type Obj, qs } from "../../worker/value";
import { cursor, ids, size, text, whole, wordId } from "../args";
import { appealItem, eligibility, violations } from "./appeals";
import { bundleCreate, bundleQuote } from "./bundle";
import { ASSET_TYPE, IC, maybeGroup, target, typeId, write } from "./shared";

const folder = (p: Obj): string => `${IC}/folders/${wordId(p, "folderId")}`;
const items = (p: Obj): Obj => ({ items: ids(p, "assetIds").map((id) => ({ id: String(id), itemType: "Asset" })) });
const read = (url: (p: Obj) => string): Action => (p, f) => get(url(p), f);
const change = (make: (p: Obj) => Req): Action => (p, f) => write(p, f, make(p));
/** Kinds of content label, by Creator Hub's own number. */
const label = (p: Obj) => { const t = target(p); return { t, type: p.metadataAppealType === undefined ? wrong("metadataAppealType (a number from Creator Hub) is required.") : whole(p, "metadataAppealType") }; };

export const creations: Tools[string] = {
  list(p, f) {
    const groupId = maybeGroup(p);
    if (p.assetType === undefined) return get(`${IC}/items/by-creator${qs({ groupId, cursor: cursor(p), limit: clampLimit(p.limit, 25, 30) })}`, f);
    const assetType = typeId(p.assetType) ?? wrong(`assetType is not a known asset type name (${Object.keys(ASSET_TYPE).slice(0, 6).join(", ")}, …).`);
    return get(`${IC}/creations/get-assets${qs({ assetType, groupId, isArchived: p.archived === true ? true : undefined, limit: size(p, 50), cursor: cursor(p) })}`, f);
  },
  details: (p, f) => get(`${IC}/creations/get-asset-details`, f, { method: "POST", body: { AssetIds: ids(p, "assetIds") } }),
  folders: read((p) => `${IC}/folders${qs({ groupId: maybeGroup(p) })}`),
  folder_items: read((p) => `${folder(p)}/items${qs({ limit: clampLimit(p.limit, 50, 50), cursor: cursor(p) })}`),
  folder_create: change((p) => { const groupId = maybeGroup(p); return req("POST", `${IC}/folders`, { name: text(p, "name", 100), ...(p.folderId === undefined ? {} : { parentFolderId: wordId(p, "folderId") }), ...(groupId ? { groupId } : {}) }); }),
  folder_rename: change((p) => req("PATCH", folder(p), { name: text(p, "name", 100) })),
  folder_delete: change((p) => req("DELETE", folder(p))),
  folder_add: change((p) => req("POST", `${folder(p)}/items`, items(p))),
  folder_remove: change((p) => req("DELETE", `${folder(p)}/items`, items(p))),
  bundle_quote: bundleQuote, bundle_create: bundleCreate,
  bundle_status: read((p) => `${IC}/bundles/status/${wordId(p, "creationStatusId")}`),
  appeal_status: read((p) => { const { t, type } = label(p); return `${IC}/content-metadata/appeal-status${qs({ TargetType: t.type, TargetId: t.id, AppealType: type })}`; }),
  appeal_metadata: change((p) => { const { t, type } = label(p); return req("POST", `${IC}/content-metadata/appeal`, { targetType: t.type, targetId: t.id, appealType: type }); }),
  violations, appeal_eligibility: eligibility, appeal_item: appealItem,
};
