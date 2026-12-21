// Part B Open Cloud key actions, run in the MCP helper: place publish, rollback, place instances, translate text, user notifications.
// Each returns the Roblox answer, or the exact request for dryRun:true (no key secret, nothing sent). Errors throw OcError/FileError.
import { readFileSync } from "node:fs";
import { inspectFile } from "./file.mjs";
import { OcError, pickKey, ocRequest } from "./request.mjs";

const MB = 1024 * 1024;
// shortcut: Guess: 100 MB, check Roblox's place publish limit (not in the OpenAPI spec or creator-docs on 2026-12-20).
const PLACE_FILE = { exts: ["rbxl", "rbxlx"], max: 100 * MB };

const bad = (m) => { throw new OcError("bad_request", m); };
const id = (a, k) => Number.isSafeInteger(a[k]) && a[k] > 0 ? a[k] : bad(`${k} must be a positive integer.`);
const INSTANCE = /^(?:root|[0-9a-f-]{1,64})$/;
const inst = (a) => a.instanceId === undefined ? "root" : typeof a.instanceId === "string" && INSTANCE.test(a.instanceId) ? a.instanceId : bad("instanceId must be root or an instance id (hex with dashes).");
const key = (a, scope, op, target) => pickKey({ apiKeyId: a.apiKeyId, groupId: a.groupId, scope, op, target });
/** Stops unless the place belongs to the universe. Follows the place list to its end: "not found yet" is not "not in it". */
async function inUniverse(ctx, u, p) {
  const seen = new Set();
  for (let cursor; ;) {
    let d;
    try { d = await ctx.bridge("dev.places", { universeId: u, all: true, ...(cursor ? { cursor } : {}) }); }
    catch (e) { throw new OcError("lookup_failed", `Could not check that place ${p} is in universe ${u}: ${e?.message ?? "no answer"} Nothing was sent.`, { cause: e?.code, details: e?.details }); }
    if (Array.isArray(d?.places) && d.places.some((x) => x?.placeId === p)) return;
    cursor = d?.nextCursor;
    if (!Array.isArray(d?.places) || (cursor && seen.has(cursor))) throw new OcError("lookup_failed", `Could not read the whole place list of universe ${u}, so place ${p} is not confirmed. Nothing was sent.`);
    if (!cursor) throw new OcError("bad_request", `Place ${p} is not in universe ${u} (checked with roxtra_universe_places).`);
    seen.add(cursor);
  }
}
const preview = (method, path, extra) => ({ dryRun: true, action: extra.action, method, url: "https://apis.roblox.com" + path, ...extra.show });

/** Key actions by tool. Each: (args, ctx, fetchImpl) => result. ctx.bridge runs worker ops (place membership check). */
export const KEY_ACTIONS = {
  roxtra_places: {
    // Saves (default) or publishes a place file as a new version. The place must belong to the universe.
    async publish(a, ctx, f) {
      const u = id(a, "universeId"), p = id(a, "placeId"), versionType = a.versionType ?? "Saved";
      if (!["Saved", "Published"].includes(versionType)) bad("versionType must be Saved or Published.");
      const info = await inspectFile(a.file, PLACE_FILE);
      await inUniverse(ctx, u, p);
      const path = `/universes/v1/${u}/places/${p}/versions`;
      if (a.dryRun === true) return preview("POST", `${path}?versionType=${versionType}`, { action: "publish", show: { file: { name: info.name, size: info.size, sha256: info.sha256 } } });
      const k = key(a, "universe-places", "write", u);
      const r = await ocRequest(k, { method: "POST", path, query: { versionType }, headers: { "content-type": info.ext === "rbxlx" ? "application/xml" : "application/octet-stream" },
        form: readFileSync(info.path), timeoutMs: 85_000, scope: "universe-places", op: "write", target: u }, f);
      return { universeId: u, placeId: p, versionType, versionNumber: r.data?.versionNumber ?? null };
    },
    // Same endpoint and scope as roxtra_cloud_assets rollback: a place is an asset.
    async rollback(a, ctx, f) {
      const u = id(a, "universeId"), p = id(a, "placeId"), n = id(a, "versionNumber");
      await inUniverse(ctx, u, p);
      const path = `/assets/v1/assets/${p}/versions:rollback`, body = { assetVersion: `assets/${p}/versions/${n}` };
      if (a.dryRun === true) return preview("POST", path, { action: "rollback", show: { body } });
      return (await ocRequest(key(a, "asset", "write"), { method: "POST", path, body, scope: "asset", op: "write" }, f)).data;
    },
    async instance_get(a, _ctx, f) {
      const u = id(a, "universeId");
      return (await ocRequest(key(a, "universe.place.instance", "read", u), { path: `/cloud/v2/universes/${u}/places/${id(a, "placeId")}/instances/${inst(a)}`, scope: "universe.place.instance", op: "read", target: u }, f)).data;
    },
    async instance_children(a, _ctx, f) {
      const u = id(a, "universeId");
      return (await ocRequest(key(a, "universe.place.instance", "read", u), { path: `/cloud/v2/universes/${u}/places/${id(a, "placeId")}/instances/${inst(a)}:listChildren`,
        query: { maxPageSize: a.limit, pageToken: a.cursor }, scope: "universe.place.instance", op: "read", target: u }, f)).data;
    },
    // Long: Roblox answers with an operation; read it with instance_operation.
    async instance_update(a, _ctx, f) {
      const u = id(a, "universeId"), path = `/cloud/v2/universes/${u}/places/${id(a, "placeId")}/instances/${inst(a)}`;
      if (a.instance === null || typeof a.instance !== "object" || Array.isArray(a.instance)) bad("instance must be the engineInstance object to write (such as {\"Details\":{\"Script\":{\"Source\":\"print(1)\"}}}).");
      if (typeof a.updateMask !== "string" || !/^[\w.,]{1,200}$/.test(a.updateMask)) bad("updateMask must name the fields to change, such as engineInstance.Details.Script.Source.");
      const body = { engineInstance: a.instance };
      if (a.dryRun === true) return preview("PATCH", `${path}?updateMask=${a.updateMask}`, { action: "instance_update", show: { body } });
      return (await ocRequest(key(a, "universe.place.instance", "write", u), { method: "PATCH", path, query: { updateMask: a.updateMask }, body, scope: "universe.place.instance", op: "write", target: u }, f)).data;
    },
    async instance_operation(a, _ctx, f) {
      const u = id(a, "universeId"), opId = typeof a.operationId === "string" && /^[\w-]{1,100}$/.test(a.operationId) ? a.operationId : bad("operationId must be the id instance_update returned.");
      return (await ocRequest(key(a, "universe.place.instance", "read", u), { path: `/cloud/v2/universes/${u}/places/${id(a, "placeId")}/instances/${inst(a)}/operations/${opId}`, scope: "universe.place.instance", op: "read", target: u }, f)).data;
    },
  },
  roxtra_localization: {
    // Roblox's translation; it needs universe:write on the key though it changes nothing.
    async translate_text(a, _ctx, f) {
      const u = id(a, "universeId");
      if (typeof a.text !== "string" || !a.text || a.text.length > 4000) bad("text must be 1-4000 characters.");
      if (!Array.isArray(a.targetLanguageCodes) || !a.targetLanguageCodes.length) bad("targetLanguageCodes must list at least one language code.");
      const body = { text: a.text, targetLanguageCodes: a.targetLanguageCodes, ...(a.sourceLanguageCode ? { sourceLanguageCode: a.sourceLanguageCode } : {}) };
      if (a.dryRun === true) return preview("POST", `/cloud/v2/universes/${u}:translateText`, { action: "translate_text", show: { body } });
      return (await ocRequest(key(a, "universe", "write", u), { method: "POST", path: `/cloud/v2/universes/${u}:translateText`, body, scope: "universe", op: "write", target: u }, f)).data;
    },
  },
  roxtra_experience_comms: {
    // An experience notification (a template made with template_create, by its messageId) to one user who opted in.
    async notify_user(a, _ctx, f) {
      const u = id(a, "universeId"), to = id(a, "userId");
      if (typeof a.messageId !== "string" || !/^[\w-]{1,100}$/.test(a.messageId)) bad("messageId must be the notification template id.");
      const payload = { type: "MOMENT", messageId: a.messageId, ...(a.parameters ? { parameters: a.parameters } : {}), ...(a.launchData ? { joinExperience: { launchData: a.launchData } } : {}) };
      const path = `/cloud/v2/users/${to}/notifications`, body = { source: { universe: `universes/${u}` }, payload };
      if (a.dryRun === true) return preview("POST", path, { action: "notify_user", show: { body } });
      return (await ocRequest(key(a, "user.user-notification", "write"), { method: "POST", path, body, scope: "user.user-notification", op: "write" }, f)).data;
    },
  },
};

/** run() for a tool that mixes cookie and key actions: key actions here, the rest through the worker op. */
export const keyOrBridge = (tool, op) => (args, ctx) => {
  const act = KEY_ACTIONS[tool]?.[args.action];
  return act ? act(args, ctx, ctx.fetch ?? fetch) : ctx.bridge(op, args);
};
