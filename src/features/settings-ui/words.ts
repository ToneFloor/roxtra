// Build time only: the registry and text/ become three small files. A page loads the first at once, the second when someone searches or
// asks for details. The popup needs neither.
import { SETTINGS } from "../../core/settings/registry";
import type { SettingDef } from "../../core/settings/types";
import type { More, Opt } from "./model";
import { hay, splitDesc } from "./search";
import { SECTIONS } from "./sections";
import { TEXT, type Text } from "./text";

export type PopupRow = { readonly id: string; readonly title: string; readonly page: string; readonly on: boolean };

const wordsOf = (d: SettingDef, t: Text | undefined, choices: SettingDef["choices"], place: string) =>
  " " + [...new Set(hay(place, d.label, d.desc, d.keywords, d.group, d.page, ...(d.choices ?? []).map((c) => c.label), t?.title, t?.short, t?.more, ...(choices ?? []).map((c) => c.label)).trim().split(" "))].join(" ");

/** `clips`: the settings that have a clip. */
export function build(clips: readonly string[] = [], defs: readonly SettingDef[] = SETTINGS): { settings: Opt[]; more: Record<string, More>; popup: PopupRow[] } {
  const settings: Opt[] = [], more: Record<string, More> = {}, popup: PopupRow[] = [];
  // the areas' files come in any order; text/ holds the order the page shows
  const rank = new Map(Object.keys(TEXT).map((id, i) => [id, i]));
  const places = new Map(SECTIONS.flatMap((s) => s.groups.flatMap((g) => g.ids.split(" ").map((id) => [id, `${s.title} ${g.title}`]))));
  for (const d of [...defs].sort((a, b) => (rank.get(a.id) ?? 1e4) - (rank.get(b.id) ?? 1e4))) {
    const t = TEXT[d.id], cut = splitDesc(d.desc), title = t?.title ?? d.label, choices = d.choices?.map((c) => ({ value: c.value, label: t?.choices?.[c.value] ?? c.label }));
    const { id, group, type, min, max, step, parent, parentValue, requires, risk, safety, needs, page } = d;
    settings.push({ id, group, type, default: d.default, title, short: t?.short ?? cut.short, choices, min, max, step, parent, parentValue, requires, risk, safety, needs, page, does: t?.does, ...(clips.includes(id) ? { clip: true } : {}) });
    more[id] = { more: t?.more ?? (t ? d.desc ?? "" : cut.rest), words: wordsOf(d, t, choices, places.get(id) ?? "") };
    if (type === "toggle" && !parent && page) popup.push({ id, title, page, on: d.default === true });
  }
  return { settings, more, popup };
}
