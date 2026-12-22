// A saved layout: chrome.storage.local "roxtra.layout" = { v: 1, sidebar, topbar, home }, each { order, hidden, links }. Pure.
// Keys: a link's path with numbers as "*" ("/users/*/profile"), "#<id>", "text:<label>", "custom:<n>" for the user's own links.
import type { Plan } from "./order";

export type CustomLink = { key: string; label: string; url: string };
export type ListCfg = { order: string[]; hidden: string[]; links: CustomLink[] };
export type Region = "sidebar" | "topbar" | "home";
export type LayoutCfg = { v: 1 } & Record<Region, ListCfg>;
export type LiveItem = { key: string; label: string };
export type Entry = LiveItem & { hidden: boolean; url?: string };

export const MAX_LINKS = 12, MAX_LABEL = 40;
const MAX_KEY = 200, MAX_URL = 500;
/** 0.8.0 stopped at 60 and forgot what was not on the page. Now it is remembered, so there is room for more. */
export const MAX_ITEMS = 200;

export const emptyList = (): ListCfg => ({ order: [], hidden: [], links: [] });
export const emptyLayout = (): LayoutCfg => ({ v: 1, sidebar: emptyList(), topbar: emptyList(), home: emptyList() });
export const isEmpty = (l: ListCfg): boolean => !l.order.length && !l.hidden.length && !l.links.length;

/** https on roblox.com or below it, or a path on this site. Everything else, scripts and look-alike hosts included, is null. */
export function safeUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!s || s.length > MAX_URL || /[\u0000-\u001f\u007f\s\\]/.test(s)) return null;
  if (s[0] === "/") return s[1] === "/" ? null : s;
  const u = tryUrl(s);
  return u && u.protocol === "https:" && !u.username && !u.password && !u.port && /(^|\.)roblox\.com$/.test(u.hostname) ? u.href : null;
}
const tryUrl = (s: string, base?: string): URL | null => { try { return new URL(s, base); } catch { return null; } };

export function keyFromHref(href: string): string | null {
  const u = tryUrl(href, "https://www.roblox.com/");
  if (!u || !/^https?:$/.test(u.protocol)) return null;
  const path = u.pathname.toLowerCase().replace(/\d+/g, "*").replace(/\/+$/, "") || "/";
  return /^(www\.)?roblox\.com$/.test(u.hostname) ? path : u.hostname + path;
}

const text = (v: unknown, max: number): string => typeof v === "string" ? v.trim().slice(0, max) : "";
const obj = (v: unknown): Record<string, unknown> => v && typeof v === "object" ? v as Record<string, unknown> : {};
const list = (v: unknown): unknown[] => Array.isArray(v) ? v.slice(0, 1000) : [];

function readList(raw: unknown, withLinks: boolean): ListCfg {
  const r = obj(raw), links = new Map<string, CustomLink>();
  if (withLinks) for (const l of list(r["links"]).map(obj)) {
    const key = text(l["key"], MAX_KEY), label = text(l["label"], MAX_LABEL), url = safeUrl(l["url"]);
    if (label && url && key.startsWith("custom:") && !links.has(key) && links.size < MAX_LINKS) links.set(key, { key, label, url });
  }
  const keys = (v: unknown) => [...new Set(list(v).map((k) => text(k, MAX_KEY)))].filter((k) => k && (!k.startsWith("custom:") || links.has(k))).slice(0, MAX_ITEMS);
  return { order: keys(r["order"]), hidden: keys(r["hidden"]), links: [...links.values()] };
}
/** Anything in, a valid layout out: from storage, or from a file. */
export function normalizeLayout(raw: unknown): LayoutCfg {
  const r = obj(raw);
  return { v: 1, sidebar: readList(r["sidebar"], true), topbar: readList(r["topbar"], true), home: readList(r["home"], false) };
}

/** What the editor lists: the saved order, then what Roblox added since, then links without a place. Rows that are not on the page are left out
 *  here and kept by `keepUnseen` when the list is saved. */
export function mergeLive(cfg: ListCfg, live: readonly LiveItem[]): Entry[] {
  const all = new Map<string, Omit<Entry, "hidden">>(), links = new Map(cfg.links.map((l) => [l.key, l]));
  for (const { key, label } of live) if (!all.has(key)) all.set(key, { key, label });
  for (const [key, l] of links) all.set(key, { key, label: l.label, url: l.url });
  return [...new Set([...cfg.order, ...live.map((l) => l.key), ...links.keys()])].flatMap((k) => { const e = all.get(k); return e ? [{ ...e, hidden: cfg.hidden.includes(k) }] : []; });
}
/** Refused, not cut: a list that is too long would lose something without a word. */
export const tooLong = (p: Plan): boolean => p.order.length > MAX_ITEMS || p.hidden.length > MAX_ITEMS;

export function moveItem(order: readonly string[], key: string, by: number): string[] {
  const from = order.indexOf(key), out = [...order];
  if (from < 0) return out;
  out.splice(from, 1);
  out.splice(Math.max(0, Math.min(order.length - 1, from + by)), 0, key);
  return out;
}
export function toggleHidden(cfg: ListCfg, key: string, hide = !cfg.hidden.includes(key)): ListCfg {
  const rest = cfg.hidden.filter((k) => k !== key);
  return { ...cfg, hidden: hide ? [...rest, key] : rest };
}

export function addLink(cfg: ListCfg, name: string, address: string): { list: ListCfg; error?: string } {
  const label = text(name, MAX_LABEL), url = safeUrl(address);
  if (!label) return { list: cfg, error: "Give the link a name." };
  if (!url) return { list: cfg, error: "Only https://…roblox.com links or paths starting with / are allowed." };
  if (cfg.links.length >= MAX_LINKS) return { list: cfg, error: `At most ${MAX_LINKS} custom links.` };
  let n = 1;
  while (cfg.links.some((l) => l.key === `custom:${n}`)) n++;
  const key = `custom:${n}`;
  return { list: { order: [...cfg.order, key], hidden: cfg.hidden, links: [...cfg.links, { key, label, url }] } };
}
export const removeLink = (cfg: ListCfg, key: string): ListCfg => ({ order: cfg.order.filter((k) => k !== key), hidden: cfg.hidden.filter((k) => k !== key), links: cfg.links.filter((l) => l.key !== key) });

export const exportLayout = (cfg: LayoutCfg): string => JSON.stringify(normalizeLayout(cfg), null, 2);
export function importLayout(file: string): { cfg?: LayoutCfg; error?: string } {
  if (file.length > 200_000) return { error: "That is too long for a layout." };
  let raw: unknown;
  try { raw = JSON.parse(file); } catch { return { error: "That isn't valid JSON." }; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "Expected a layout object." };
  return obj(raw)["v"] === 1 ? { cfg: normalizeLayout(raw) } : { error: "Unknown layout version." };
}
