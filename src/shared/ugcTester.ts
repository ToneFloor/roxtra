// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-1.js:112292-112300 (UGC Tester setting: what it tries: clothing, accessories, layered clothing, heads, body parts), 153045 (/ugc-tester page route), src/main-deferred/chunk-121.js:2680, 3322 (page title and heading). Feature scope and naming only; the code is ROXTRA's own, on its 3D viewer and render helper.
// Pure logic for the UGC Tester (src/content/ugcTester.ts): read asset / bundle ids out of pasted text and links, and compose the avatar
// definition that is rendered (base avatar or mannequin + the tested items, rig, body colour). No DOM, no network.
// Verified by test/unit/ugctester.test.mjs.
import { buildItemAvatar, mannequinAvatar, previewable, type V2Avatar } from "./avatar3d";

export type Ref = { id: number; kind: "asset" | "bundle" };
export const MAX_REFS = 30;

/**
 * Asset and bundle ids from pasted text: bare numbers, roblox.com item / bundle / library links (any language prefix),
 * Creator Store links, `?id=` links and `rbxassetid://`. Order kept, duplicates dropped, at most MAX_REFS.
 */
export function parseRefs(text: string): Ref[] {
  const out: Ref[] = [];
  const seen = new Set<string>();
  const push = (id: number, kind: Ref["kind"]) => {
    if (!Number.isSafeInteger(id) || id <= 0 || out.length >= MAX_REFS) return;
    const k = kind + id;
    if (!seen.has(k)) { seen.add(k); out.push({ id, kind }); }
  };
  for (const raw of String(text ?? "").split(/[\s,;]+/)) {
    const t = raw.trim();
    if (!t) continue;
    let m: RegExpExecArray | null;
    if ((m = /^\d{1,19}$/.exec(t))) push(Number(t), "asset");
    else if ((m = /\/bundles\/(\d+)/i.exec(t))) push(Number(m[1]), "bundle");
    else if ((m = /\/(?:catalog|library|store\/asset|marketplace\/asset|creations\/(?:store|catalog))\/(\d+)/i.exec(t))) push(Number(m[1]), "asset");
    else if ((m = /rbxassetid:\/\/(\d+)/i.exec(t)) || (m = /[?&](?:id|assetId)=(\d+)/i.exec(t))) push(Number(m[1]), "asset");
  }
  return out;
}

/** One tested asset, resolved (name + type) by the UI. */
export type TestItem = { id: number; name: string; assetTypeId: number; on: boolean; from?: number };
export type Rig = "R15" | "R6";
export type Look = { base: V2Avatar | null; items: TestItem[]; rig: Rig | null; color: string | null };

const PARTS = ["headColor3", "torsoColor3", "rightArmColor3", "leftArmColor3", "rightLegColor3", "leftLegColor3"] as const;
/** "#aabbcc" / "AABBCC" -> "AABBCC"; null when it is not a 6-digit hex colour. */
export const hex6 = (c: string | null | undefined): string | null => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c ?? "").trim()); return m ? m[1].toUpperCase() : null; };

/**
 * The definition to render: the base (your avatar, or the grey mannequin), then every switched-on item in list order with the
 * same rules as item try-on (single-slot types replace, heads replace each other, accessories stack up to 10), then the rig and
 * one body colour for all six parts. Items that cannot be shown on an avatar are skipped. Never mutates its input.
 */
export function composeLook(l: Look): { avatar: V2Avatar; skipped: number[] } {
  let av: V2Avatar = l.base ? { ...l.base, assets: (l.base.assets ?? []).map((a) => ({ ...a })) } : mannequinAvatar();
  const skipped: number[] = [];
  for (const it of l.items) {
    if (!it.on) continue;
    const next = previewable(it.assetTypeId) ? buildItemAvatar(av, { id: it.id, assetTypeId: it.assetTypeId }) : null;
    if (next) av = next; else skipped.push(it.id);
  }
  if (l.rig) av = { ...av, playerAvatarType: l.rig };
  const c = hex6(l.color);
  if (c) av = { ...av, bodyColor3s: Object.fromEntries(PARTS.map((p) => [p, c])) };
  return { avatar: av, skipped };
}

/** Layered clothing (64-72) does not render on R6 bodies: tell the user instead of showing a silent no-op. */
export const layeredOnR6 = (l: Look): boolean => (l.rig ?? l.base?.playerAvatarType ?? "R15") === "R6" && l.items.some((i) => i.on && i.assetTypeId >= 64 && i.assetTypeId <= 72);

/** Plain words for an asset type the tester cannot put on an avatar. */
export function whyNot(assetTypeId: number): string {
  if (assetTypeId === 1 || assetTypeId === 13) return "An image or decal: paste the Shirt, Pants or T-Shirt id that uses it";
  if (assetTypeId === 61 || (assetTypeId >= 48 && assetTypeId <= 56) || assetTypeId === 78) return "Animations and emotes cannot be shown on a still model";
  if (assetTypeId === 0) return "Not found, or not an avatar item";
  return "This kind of asset cannot be worn";
}

/** Skin tones offered next to "Keep" and the colour picker (Roblox palette hex). */
export const SKIN = ["FFCC99", "EAB892", "CC8E69", "A05F35", "7C5C46", "694028", "F8F8F8", "A3A2A5", "635F62", "1B2A35"];
