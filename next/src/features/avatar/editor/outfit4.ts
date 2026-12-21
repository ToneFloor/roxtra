// Outfits and published looks from the full editor: save, replace, rename, delete, publish. Each is one request with an allow list of its own, and
// each that takes something away asks first, with the name Roblox has for it right then.
import { h } from "../../../core";
import { confirm } from "../../../ui/window.shared";
import { checkOutfitName, describeDiff, diffLooks, preview, send, viewer, type Look, type Step } from "../api/avatar.shared";
import type { Saved } from "../api/outfits.shared";
import { COLOR_KEYS, isObj, needId, SCALE_KEYS } from "../look/types";
import { pickAll, wearingPayload } from "../look/steps";
import type { Life } from "../net";
import type { Stage } from "../staged/state";
import { outfitNow } from "./press";

const V4 = "https://avatar.roblox.com/v4/outfits", LOOKS = "https://apis.roblox.com/look-api/v1/looks";
const LOOK_ID = /^[\w-]{1,60}$/, PARTS = ["UpdateBodyColors", "UpdateAssets", "UpdateAvatarType", "UpdateScales"];
/** `background` null: not known, so an outfit is saved without one and a replaced one keeps its own. */
const body = (name: string, l: Look, background: number | null) => ({
  ...(background === null ? {} : { updateOutfitConfig: { backgroundRequestModel: { id: background } } }),
  updateOutfitModel: { name, assets: wearingPayload(l.assets).assets, ...(l.colors ? { bodyColors: pickAll(COLOR_KEYS, l.colors) } : {}), ...(l.scales ? { scale: pickAll(SCALE_KEYS, l.scales) } : {}), ...(l.type ? { playerAvatarType: l.type } : {}) },
});
export const createStep = (name: string, l: Look, background: number | null): Step => ({ label: "Save as new outfit", method: "POST", url: `${V4}/create`, body: { outfitDefinition: body(name.trim(), l, background) } });
export const replaceStep = (id: number, name: string, l: Look, background: number | null): Step => ({ label: "Replace outfit", method: "PATCH", url: `${V4}/${needId(id, "outfit")}`,
  body: { updateTypes: [...PARTS, ...(background === null ? [] : ["UpdateBackground"])], outfitDefinition: body(name, l, background) } });
export const renameStep = (id: number, name: string): Step => ({ label: "Rename outfit", method: "PATCH", url: `${V4}/${needId(id, "outfit")}`, body: { updateTypes: ["UpdateName"], outfitDefinition: { updateOutfitModel: { name: name.trim() } } } });
export const deleteStep = (id: number): Step => ({ label: "Delete outfit", method: "POST", url: `https://avatar.roblox.com/v1/outfits/${needId(id, "outfit")}/delete`, body: {} });
export const publishStep = (name: string, description: string, l: Look): Step => ({ label: "Publish look", method: "POST", url: `${LOOKS}/create`, body: { name, description, displayProperties: null,
  avatarProperties: { playerAvatarType: l.type, scale: l.scales && pickAll(SCALE_KEYS, l.scales), bodyColor3s: l.colors && pickAll(COLOR_KEYS, l.colors) }, assets: wearingPayload(l.assets).assets } });
export function unpublishStep(id: string): Step {
  if (!LOOK_ID.test(id)) throw new Error("bad look id");
  return { label: "Delete published look", method: "DELETE", url: `${LOOKS}/${id}`, body: {} };
}
/** Throws unless it is one of the six above, with nothing half in it. */
export function checkOutfitStep(s: Step): Step {
  const no = (): never => { throw new Error("blocked request: this is not an outfit change"); }, b = s.body;
  if (!isObj(b)) return no();
  const key = `${s.method} ${s.url}`, def = b["outfitDefinition"], m = isObj(def) ? def["updateOutfitModel"] : null, types = b["updateTypes"];
  const named = isObj(m) && typeof m["name"] === "string" && !!m["name"].trim(), whole = named && Array.isArray(m["assets"]) && isObj(m["bodyColors"]) && isObj(m["scale"]) && (m["playerAvatarType"] === "R6" || m["playerAvatarType"] === "R15");
  if (key === `POST ${V4}/create`) return whole ? s : no();
  if (s.method === "PATCH" && s.url.startsWith(`${V4}/`) && /^[1-9]\d{0,15}$/.test(s.url.slice(V4.length + 1))) {
    if (!Array.isArray(types)) return no();
    if (types.join() === "UpdateName") return named && Object.keys(m).length === 1 ? s : no();
    const back = isObj(def) && def["updateOutfitConfig"] !== undefined;
    return whole && types.join() === [...PARTS, ...(back ? ["UpdateBackground"] : [])].join() ? s : no();
  }
  if (/^POST https:\/\/avatar\.roblox\.com\/v1\/outfits\/[1-9]\d{0,15}\/delete$/.test(key)) return Object.keys(b).length ? no() : s;
  if (key === `POST ${LOOKS}/create`) { const p = b["avatarProperties"]; return typeof b["name"] === "string" && b["name"] && Array.isArray(b["assets"]) && isObj(p) && isObj(p["scale"]) && isObj(p["bodyColor3s"]) && (p["playerAvatarType"] === "R6" || p["playerAvatarType"] === "R15") ? s : no(); }
  if (s.method === "DELETE" && s.url.startsWith(`${LOOKS}/`) && LOOK_ID.test(s.url.slice(LOOKS.length + 1))) return s;
  return no();
}

// ── from a press ──
const LOGIN: Saved = { ok: false, text: "Sign in to Roblox first." }, NO: Saved = { ok: false, text: "" };
const done = (r: Awaited<ReturnType<typeof send>>, good: string, maybe: string): Saved => r.state === "done" ? { ok: true, text: good } : { ok: false, text: r.state === "unknown" ? `Roblox did not answer, so ${maybe} Look before you try again.` : r.why };
/** What the editor shows, on top of what is worn at this moment. */
async function shown(life: Life, s: Stage): Promise<Look | { error: string }> { const p = await preview(life, s.edit); return "error" in p ? p : p.out; }

export async function replaceWithDraft(life: Life, s: Stage, id: number): Promise<Saved> {
  const me = viewer();
  if (!me) return LOGIN;
  const old = await outfitNow(life, id, true).catch(() => null), now = await shown(life, s);
  if (!old || !old.name) return { ok: false, text: "What is in this outfit now could not be loaded, so nothing was replaced. Try again." };
  if ("error" in now) return { ok: false, text: now.error };
  const d = diffLooks(old.look, now), back = s.rest.background, moved = back !== null && old.background !== undefined && back !== old.background;
  if (d.noop && !moved) return { ok: true, text: `"${old.name}" already is what you see.` };
  if (!await confirm({ title: `Replace "${old.name}"?`, confirm: "Replace", danger: true, body: h("div", null, h("p", null, "What you see in the editor takes its place. What was saved in this outfit is gone."),
    h("ul", null, [...describeDiff(d, { add: "Added to the outfit", remove: "Gone from the outfit" }).filter(() => !d.noop), ...(moved ? ["Another background"] : [])].map((l) => h("li", null, l)))) })) return NO;
  return done(await send(life, me, async () => {
    const is = await outfitNow(life, id, true);
    if (is.name !== old.name || is.background !== old.background || !diffLooks(old.look, is.look).noop) return { error: `"${old.name}" was changed somewhere else in the meantime. Nothing was replaced.` };
    return replaceStep(id, is.name, now, back);
  }, undefined, checkOutfitStep), `"${old.name}" is now what you see.`, "the outfit may be replaced.");
}
export async function renameOutfit(life: Life, id: number, name: string): Promise<Saved> {
  const me = viewer(), wrong = checkOutfitName(name);
  if (!me || wrong) return wrong ? { ok: false, text: wrong } : LOGIN;
  return done(await send(life, me, () => Promise.resolve(renameStep(id, name)), undefined, checkOutfitStep), `It is called "${name.trim()}" now.`, "it may have the new name.");
}
export async function deleteOutfit(life: Life, id: number): Promise<Saved> {
  const me = viewer();
  if (!me) return LOGIN;
  const o = await outfitNow(life, id, true).catch(() => null);
  if (!o || !o.name) return { ok: false, text: "This outfit could not be read, so nothing was deleted. Try again." };
  if (!await confirm({ title: `Delete "${o.name}"?`, confirm: "Delete", danger: true, body: `Your outfit "${o.name}" is gone for good. What you wear stays.` })) return NO;
  return done(await send(life, me, async () => (await outfitNow(life, id, true)).name === o.name ? deleteStep(id) : { error: "This outfit was changed somewhere else in the meantime. Nothing was deleted." }, undefined, checkOutfitStep), `"${o.name}" is deleted.`, "it may be deleted.");
}
export async function publish(life: Life, s: Stage, name: string, description: string): Promise<Saved> {
  const me = viewer(), n = name.trim().slice(0, 1000) || "Untitled Avatar", d = description.trim().slice(0, 1000) || "An avatar";
  if (!me) return LOGIN;
  const l = await shown(life, s);
  if ("error" in l) return { ok: false, text: l.error };
  if (!await confirm({ title: `Publish "${n}"?`, confirm: "Publish", body: h("div", null, h("p", null, "Everyone can see it on the Marketplace, under your name."), h("p", null, `${l.assets.length} items: ${l.assets.map((a) => a.name).join(", ")}`)) })) return NO;
  return done(await send(life, me, () => Promise.resolve(publishStep(n, d, l)), undefined, checkOutfitStep), `"${n}" is published.`, "it may be published.");
}
export async function unpublish(life: Life, id: string, name: string): Promise<Saved> {
  const me = viewer();
  if (!me) return LOGIN;
  if (!await confirm({ title: `Delete "${name}"?`, confirm: "Delete", danger: true, body: "Your published look is taken off the Marketplace for good." })) return NO;
  return done(await send(life, me, () => Promise.resolve(unpublishStep(id)), undefined, checkOutfitStep), `"${name}" is no longer published.`, "it may be deleted.");
}
