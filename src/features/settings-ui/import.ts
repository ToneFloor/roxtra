// What the page says after a settings file was read. What a file may change is the core's decision (core/settings/import.ts).
import { many } from "../../core/format";
import type { ImportPlan } from "../../core/settings/import";

/** A real export is under 1 MB. */
export const MAX_FILE = 5_000_000;

/** The report, as plain sentences and lists. `name` gives a setting's title. */
export function importReport(p: ImportPlan, saved: boolean, friends: readonly (string | string[])[], name: (id: string) => string, inRoblox: boolean): { title: string; lines: (string | string[])[] } {
  const lines: (string | string[])[] = [saved
    ? `${many(p.imported, "setting")} imported.${p.ignored ? ` ${many(p.ignored, "entry was", "entries were")} skipped because ${p.ignored === 1 ? "it was" : "they were"} unknown or not valid.` : ""}`
    : "Couldn't save the imported settings. Try importing the file again."];
  if (p.skippedActions) lines.push("Settings that act on your account stayed the same. You can change them in All settings.");
  lines.push(...friends);
  if (p.blocked.length) lines.push("An import can't enable settings that act on your account, run in the background or start Roblox.", p.blocked.map(name), "You can enable these settings yourself.");
  if (p.kept.length) lines.push("Your safety settings stayed the same. An import can't weaken them.", p.kept.map(name));
  if (p.css !== null) lines.push(inRoblox ? "This file also contains custom CSS. It has NOT been applied: custom CSS can only be set in All settings."
    : "This file also contains custom CSS. It has NOT been applied. CSS from someone else can hide or move buttons, including the ones that ask you to confirm.");
  return { title: saved ? "Import finished" : "Settings couldn't be imported", lines };
}
