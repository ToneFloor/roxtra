// The page's end of the right-click menu "Copy ID", "Copy clean link" and "Copy universe ID".
import type { Ctx } from "../../../core";
import { read } from "../../../core/net";
import { toast } from "../../../ui/toast.shared";
import { id, obj } from "../parse.shared";

export type Copy = { text: string; what: "ID" | "Link" } | { universeOf: number };
/** The worker's message. null: not one we act on. */
export function parseCopy(v: unknown): Copy | null {
  const o = obj(v), place = o?.["universeOf"], text = o?.["text"];
  if (typeof place === "number" && id(place)) return { universeOf: place };
  return typeof text === "string" && text && text.length <= 300 ? { text, what: o?.["what"] === "Link" ? "Link" : "ID" } : null;
}
/** A page that has no focus may not use the clipboard the new way; the old way still works then. */
export async function toClipboard(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the old way */ }
  const box = document.createElement("textarea");
  box.value = text; box.readOnly = true; box.setAttribute("aria-hidden", "true"); box.style.cssText = "position:fixed;top:-1000px;opacity:0";
  document.body.append(box); box.select();
  try { return document.execCommand("copy"); } catch { return false; } finally { box.remove(); }
}
export async function copy(ctx: Ctx, c: Copy, say: (text: string, bad?: boolean) => void = (text, bad) => void toast({ text, kind: bad ? "bad" : "good", ms: 2500 })): Promise<void> {
  const what = "universeOf" in c ? "Universe ID" : c.what;
  const text = "universeOf" in c ? await read(ctx, `https://apis.roblox.com/universes/v1/places/${c.universeOf}/universe`, { ttl: 600_000, parse: (v) => id(obj(v)?.["universeId"]) }).then((n) => n && String(n), () => null) : c.text;
  if (!text) return say("Couldn't find the universe ID of this experience.", true);
  if (await toClipboard(text)) say(`${what} copied: ${text.length > 60 ? `${text.slice(0, 57)}…` : text}`); else say("Couldn't copy. Click the page and try again.", true);
}
