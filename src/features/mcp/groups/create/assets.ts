// The browser's part of roxtra_cloud_assets and roxtra_creator_store. The rest runs in the helper with the user's own key.
import { clampLimit, type Obj, qs } from "../../worker/value";
import { cursor, ids, maybeId, maybeText, oneOf, single, text } from "../args";
import { type Action, calls, get, idOf, type Req, req, type Tools } from "../kit";
import { AP, write } from "./shared";

const COPY = `${AP}/creator-asset-tooling-api/v1`, SHARE = `${AP}/asset-permissions-api/v1/assets`, PACK = `${AP}/packages-api/v1`;
/** assetId and assetIds never together. */
const read = (make: (p: Obj) => Req): Action => (p, f) => { single(p, "assetId", "assetIds"); const r = make(p); return get(r.url, f, { method: r.method, body: r.body }); };
const change = (make: (p: Obj) => Req): Action => (p, f) => { single(p, "assetId", "assetIds"); return write(p, f, make(p)); };
const source = (p: Obj): Obj => { const v = maybeId(p, "version"); return { sourceAssetIdentifier: { sourceAssetId: idOf(p, "assetId"), ...(v ? { sourceAssetVersionNumber: v } : {}) } }; };
const several = (p: Obj, max?: number): number[] => p.assetIds !== undefined ? ids(p, "assetIds", max) : [idOf(p, "assetId")];
/** Who gets it, and what they may do. */
const share = (p: Obj) => ({ subjectType: oneOf(p, "subjectType", ["User", "Group", "Universe"]), subjectId: String(idOf(p, "subjectId")), action: p.permission === "Edit" ? "Edit" : "Use" });

export const cloudAssets: Tools[string] = {
  dependencies: read((p) => { const pageToken = cursor(p); return req("POST", `${COPY}/dependencies`, { ...source(p), pageSize: clampLimit(p.limit, 50, 100), ...(pageToken ? { pageToken } : {}) }); }),
  deep_copy: change((p) => { const destinationAssetName = maybeText(p, "name", 100, 1); return req("POST", `${COPY}/deep-copy`, { ...source(p), ...(destinationAssetName ? { destinationAssetName } : {}) }); }),
  deep_copy_status: read((p) => { const operationId = maybeText(p, "operationId", 200, 1); return req("POST", `${COPY}/status`, { operationType: "DeepCopy", ...source(p), ...(operationId ? { operationId } : {}) }); }),
  audio_metadata: read((p) => req("GET", `${AP}/asset-metadata-retrieval-service/v1/audio/metadata?assetIds=${several(p).join(",")}`)),
  share_get: read((p) => req("GET", `${SHARE}/${idOf(p, "assetId")}/permissions`)),
  /** Roblox takes 50 at once; the tool takes 100. */
  share_grant(p, f, action) {
    single(p, "assetId", "assetIds");
    const who = share(p), list = several(p), part = (some: number[]) => req("PATCH", `${SHARE}/permissions`, { ...who, requests: some.map((assetId) => ({ assetId, grantToDependencies: p.withDependencies === true })) });
    return list.length <= 50 ? write(p, f, part(list)) : calls(() => [part(list.slice(0, 50)), part(list.slice(50))], (_, results) => ({ results }))(p, f, action);
  },
  share_revoke: change((p) => { const s = share(p); return req("DELETE", `${SHARE}/${ids({ assetId: several(p) }, "assetId", 1)[0]}/permissions`, { requests: [s] }); }),
  package_notes: read((p) => req("GET", `${PACK}/packages/assets/${idOf(p, "assetId")}/versions/notes${qs({ versionNumbers: maybeId(p, "version") })}`)),
  set_package_note: change((p) => req("POST", `${PACK}/packages/version-note/${idOf(p, "assetId")}/versions/${idOf(p, "version")}`, { message: text(p, "message", 1000) })),
  packages: read((p) => req("GET", `${PACK}/universes/${idOf(p, "universeId")}/packages${qs({ limit: clampLimit(p.limit, 50, 100), cursor: cursor(p) })}`)),
};
export const creatorStore: Tools[string] = {
  search(p, f) {
    single(p, "userId", "groupId");
    const searchCategoryType = p.category === undefined ? "Model" : oneOf(p, "category", ["Model", "Plugin", "Audio", "Decal", "MeshPart", "Video", "FontFamily"]);
    return get(`${AP}/toolbox-service/v2/assets:search${qs({ searchCategoryType, query: maybeText(p, "query", 200), maxPageSize: clampLimit(p.limit, 30, 100), pageToken: cursor(p), userId: maybeId(p, "userId"), groupId: maybeId(p, "groupId") })}`, f);
  },
  seller_ledger(p, f) {
    const what = p.ledger === undefined ? "balance" : oneOf(p, "ledger", ["balance", "payments", "payouts"]);
    return get(`${AP}/marketplace-fiat-service/v1/seller/${what}${what === "balance" ? "" : qs({ "pageInfo.pageSize": clampLimit(p.limit, 25, 100), "pageInfo.cursor": cursor(p) })}`, f);
  },
};
