// The download buttons of an item, for the File row, the icons next to the cart and the Creator Store.
import { h, type Ctx } from "../../../core";
import { button, iconButton } from "../../../ui";
import type { Life } from "../../../core/net";
import { asker } from "../ask";
import { fileMessage, saveMain, saveModel, saveParts, type From } from "./fetch.shared";
import { fileKind, isModelType, primaryLabel } from "./kind";

export const iSave = "M12 4.5v10M8 11l4 4 4-4M5 19.5h14", iTree = "M5 4.5h6v4H5zM13 10.5h6v4h-6zM13 16.5h6v4h-6zM8 8.5v10h5M8 12.5h5";
export type Thing = { id: number; name: string; typeId: number };

/** The part that reads and shows files is loaded on the first press. */
const reader = () => import("./reader").catch(() => { throw new Error("window"); });
export const fromOf = ({ signal }: Life): From => ({ ask: asker, signal, refs: async (bytes) => (await reader()).refs(bytes, signal) });
/** Busy while it works, then a sentence. A second press waits for the first. */
export async function act(ctx: Ctx, b: { set(p: { busy: boolean }): void }, say: (text: string) => void, run: () => Promise<string | void>): Promise<void> {
  b.set({ busy: true }); say("");
  let text: string | void;
  try { text = await run(); } catch (e) { if (ctx.signal.aborted) return; text = fileMessage(e); }
  b.set({ busy: false }); say(text || "");
}

export type Job = { label: string; title: string; icon?: string; run(): Promise<string | void> };
export function jobs(ctx: Ctx, t: Thing): Job[] {
  const kind = fileKind(t.typeId), main = primaryLabel(kind), from = fromOf(ctx), { id, name } = t;
  const open = (tab: "explorer" | "content") => async () => (await reader()).open(ctx, { id, name, tab });
  return [
    { ...main, icon: iSave, run: () => saveMain(from, id, name, t.typeId) },
    ...(kind === "clothing" || kind === "decal" ? [{ label: "File", title: "Save this item's file (.rbxm) to open in Roblox Studio", run: () => saveModel(from, id, name) }] : []),
    ...(kind === "textured" ? [{ label: "Texture", title: "Save the texture image(s) this item uses", run: () => saveParts(from, id, name, "textures") }, { label: "Mesh", title: "Save the mesh file(s) this item uses", run: () => saveParts(from, id, name, "meshes") }] : []),
    ...(isModelType(t.typeId) ? [{ label: "Content", title: "Images, meshes and other assets this item uses", run: open("content") }, { label: "Explorer", title: "See what is inside this item's file", run: open("explorer") }] : []),
  ];
}
export const jobButton = (ctx: Ctx, j: Job, say: (text: string) => void): HTMLElement => {
  const b = button({ label: j.label, icon: j.icon, size: "s", onPress: () => void act(ctx, b, say, j.run) });
  b.el.title = j.title;
  return b.el;
};
export const jobIcon = (ctx: Ctx, j: Job, icon: string, label: string, say: (text: string) => void): HTMLElement => {
  const b = iconButton({ icon, label, size: "s", onPress: () => void act(ctx, b, say, j.run) });
  return b.el;
};
export const note = (): { el: HTMLElement; say(text: string): void } => { const el = h("p", { class: "small muted", role: "status", style: { minHeight: "16px", marginTop: "4px" } }); return { el, say: (t) => { el.textContent = t; } }; };
