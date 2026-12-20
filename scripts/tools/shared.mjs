// Schema pieces and tool-definition kinds shared by scripts/mcp.mjs and scripts/tools/*.mjs.
// A definition is { tool, schema, readOnly } plus either op (runs in the browser worker) or run (runs in this node process).
export const NONE = { type: "object", properties: {}, additionalProperties: false };
export const RO = { readOnlyHint: true, openWorldHint: false };
export const RW = { readOnlyHint: false };

export const STR = { type: "string" }, STR0 = { type: "string", minLength: 0 }, EXPIRY = { type: "string", minLength: 0, nullable: true };
export const INT = { type: "integer", minimum: 1 }, RANK = { type: "integer", minimum: 0, maximum: 255 }, BOOL = { type: "boolean" };
export const PATH_STR = { ...STR, maxLength: 4096 };
export const ID = { type: "integer", minimum: 1 }, CURSOR = { ...STR, maxLength: 2000 };
export const FIELDS = { type: "array", items: STR, minItems: 1, maxItems: 50 };
/** Robux amounts (0 allowed). */
export const ROBUX = { type: "integer", minimum: 0, maximum: 100_000_000 };
/** The 6-digit authenticator code for a 2-step challenge. Passed straight to Roblox, never stored. */
export const TWO_STEP = { type: "string", minLength: 6, maxLength: 6, pattern: "^[0-9]{6}$" };
/** A local file path; mcp.mjs reads and checks it, then sends it to the worker in chunks (see oc/file.mjs). */
export const FILE = PATH_STR;

export const obj = (properties = {}, required) => ({ type: "object", properties, additionalProperties: false, ...(required ? { required } : {}) });
export const action = (...names) => ({ type: "string", enum: names });

/** Runs in the browser worker as op (cookie login). */
export const live = (name, op, description, schema, readOnly = false) => ({ tool: { name, description, inputSchema: schema, annotations: readOnly ? RO : RW }, op, schema, readOnly });
/** Runs in this node process: run(args, ctx) returns the result, or {ok:false, code, error} for a failure.
 *  ctx.bridge(op, params) runs a worker op (a path in params.file is staged first) and returns its data, or throws {code, message}.
 *  Use for Open Cloud key actions; a thrown error with a string code becomes {ok:false, code, error}. */
export const local = (name, run, description, schema, readOnly = false) => ({ tool: { name, description, inputSchema: schema, annotations: readOnly ? RO : RW }, run, schema, readOnly });
/** Resend a spend whose earlier outcome is unknown, after checking that it did not go through. */
export const FORCE = BOOL;
/** An id that goes into a URL path (mirrors pathId in mcpRoblox.ts). */
export const PATH_ID = { ...STR, maxLength: 100, pattern: "^[\\w-]+$" };
/** Per-action required arguments, checked before anything runs: { upload: ["file", "groupId^userId", "expectedFee|dryRun"] }.
 *  "a|b" = at least one, "a^b" = exactly one (targets), "x|dryRun" = not needed for a dry run. */
export const needs = (def, map) => ({ ...def, needs: map });
