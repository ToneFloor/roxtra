// The three lists of the editor in one shape: what is in it now, and how an edit changes what is stored.
import type { Ctx } from "../../../core";
import { homeFrom } from "../home/sections";
import { liveRows } from "../layout/live";
import { mergeLive, type Entry, type LayoutCfg, type ListCfg, type LiveItem, type Region } from "../layout/model";
import { keepUnseen, type Plan } from "../layout/order";
import { homeEntries, homePlan, liveLabeled } from "./home";
import { homeBox } from "./store";

type Get = Ctx["get"];
export const liveItems = (r: Region): LiveItem[] => { if (r !== "home") return liveRows(r); const box = homeBox(); return box ? liveLabeled(box) : []; };

/** Home without a saved layout shows the default order, so that is what an edit starts from. */
const base = (r: Region, cfg: LayoutCfg, get: Get): Plan => r !== "home" ? cfg[r] : homePlan(homeFrom(cfg), get("home.order"), get("home.hideEvent")) ?? { order: [], hidden: [] };
export const entries = (r: Region, cfg: LayoutCfg, live: readonly LiveItem[], get: Get): Entry[] => r === "home" ? homeEntries(base(r, cfg, get), live) : mergeLive(cfg[r], live);
/** Saved rows that are not on the page right now. */
export const away = (r: Region, cfg: LayoutCfg, live: readonly LiveItem[]): number => { const here = new Set(live.map((l) => l.key)), l = cfg[r]; return new Set([...l.order, ...l.hidden].filter((k) => !here.has(k) && !k.startsWith("custom:"))).size; };

function save(r: Region, cfg: LayoutCfg, rows: readonly Entry[], get: Get): ListCfg {
  const before = base(r, cfg, get), next = keepUnseen(before, rows);
  return { order: next.order, hidden: r === "home" ? next.hidden.filter((k) => k !== "event") : next.hidden, links: cfg[r].links };
}
/** Put `key` right before `next` (null: at the end). Null when one of them is gone: another tab was faster. */
export function moved(r: Region, cfg: LayoutCfg, live: readonly LiveItem[], get: Get, key: string, next: string | null): ListCfg | null {
  const rows = entries(r, cfg, live, get), row = rows.find((e) => e.key === key), rest = rows.filter((e) => e !== row), at = next === null ? rest.length : rest.findIndex((e) => e.key === next);
  if (!row || at < 0) return null;
  rest.splice(at, 0, row);
  return save(r, cfg, rest, get);
}
export const shown = (r: Region, cfg: LayoutCfg, live: readonly LiveItem[], get: Get, key: string, on: boolean): ListCfg => save(r, cfg, entries(r, cfg, live, get).map((e) => e.key === key ? { ...e, hidden: !on } : e), get);
