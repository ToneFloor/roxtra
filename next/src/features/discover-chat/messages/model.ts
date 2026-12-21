// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. (hash routes of the messages page, message schemas)
// The messages view: routes, reading a page, and what each action sends. No DOM, no network. Reading a message never sends anything.
import { isObj, posId } from "../lists/clean";
import { oneLine, plainText } from "./plain";

export const TABS = ["inbox", "sent", "news", "archive"] as const;
export type Tab = (typeof TABS)[number];
export type Route = { tab: Tab; page: number };
export type Person = { id: number; name: string; display: string };
export type Entry = { id: number; subject: string; body: string; from: Person | null; to: Person | null; created: string; isRead: boolean; isSystem: boolean };
export type Page = { entries: Entry[]; totalPages: number };
export type Action = "read" | "unread" | "archive" | "unarchive";

const API = "https://privatemessages.roblox.com/v1/";
export const PAGE_SIZE = 20, BATCH = 20; // more ids in one request: Roblox answers 400
export const TAB_LABEL: Record<Tab, string> = { inbox: "Inbox", sent: "Sent", news: "News", archive: "Archive" };
export const EMPTY_TEXT: Record<Tab, string> = { inbox: "Your inbox is empty.", sent: "You have not sent any messages.", news: "There is no news right now.", archive: "You have no archived messages." };
export const ACTION_LABEL: Record<Action, string> = { read: "Mark read", unread: "Mark unread", archive: "Archive", unarchive: "Move to inbox" };

/** Roblox's own addresses: "#!/sent?page=2". Unknown tab: the inbox. Bad page: the first. */
export function parseRoute(hash: string): Route {
  const m = /^#!?\/?([a-z]*)(?:\?(.*))?$/i.exec(hash), name = (m?.[1] ?? "").toLowerCase(), page = Number(new URLSearchParams(m?.[2] ?? "").get("page"));
  const tab = TABS.find((t) => t === name) ?? (name === "notifications" || name === "announcements" ? "news" : "inbox");
  return { tab, page: Number.isSafeInteger(page) && page > 0 ? page : 1 };
}
export const routeHash = (r: Route): string => `#!/${r.tab}${r.page > 1 ? `?page=${r.page}` : ""}`;
export const listUrl = (r: Route): string => r.tab === "news" ? `${API}announcements`
  : `${API}messages?messageTab=${TAB_LABEL[r.tab]}&pageNumber=${Math.max(0, r.page - 1)}&pageSize=${PAGE_SIZE}`;

export const snippet = (body: string, max = 90): string => oneLine(body, max);

function person(v: unknown): Person | null {
  const p = isObj(v) ? v : {}, id = posId(p["id"]), name = typeof p["name"] === "string" ? p["name"] : "";
  return id ? { id, name, display: typeof p["displayName"] === "string" && p["displayName"] ? p["displayName"] : name } : null;
}
export const nameOf = (p: Person | null): string => p ? p.display || p.name || `User ${p.id}` : "Roblox";

/** null: this is no list of messages (an error, not an empty tab). Rows without an id are left out. */
export function parsePage(v: unknown, tab: Tab): Page | null {
  if (!isObj(v) || !Array.isArray(v["collection"])) return null;
  const entries = v["collection"].flatMap((m): Entry[] => {
    const id = isObj(m) ? posId(m["id"]) : null;
    if (!id) return [];
    return [{ id, subject: plainText(m["subject"]).replace(/\s+/g, " ") || "(no subject)", body: plainText(m["body"]), from: person(m["sender"]), to: person(m["recipient"]),
      created: typeof m["created"] === "string" ? m["created"] : "", isRead: tab === "news" || tab === "sent" || m["isRead"] === true, isSystem: m["isSystemMessage"] === true }];
  });
  const pages = Number(v["totalPages"]);
  return { entries, totalPages: tab !== "news" && Number.isSafeInteger(pages) && pages > 0 ? pages : 1 };
}

export const actionsFor = (tab: Tab): Action[] => tab === "inbox" ? ["read", "unread", "archive"] : tab === "archive" ? ["read", "unread", "unarchive"] : [];
/** Only the messages the action would change. */
export const targets = (action: Action, list: readonly Entry[]): Entry[] => list.filter((e) => action === "read" ? !e.isRead : action === "unread" ? e.isRead : true);

export type Write = { url: string; body: { messageIds: number[] } };
export function writes(action: Action, ids: readonly number[]): Write[] {
  const url = `${API}messages/${action === "read" ? "mark-read" : action === "unread" ? "mark-unread" : action}`;
  return Array.from({ length: Math.ceil(ids.length / BATCH) }, (_, i) => ({ url, body: { messageIds: ids.slice(i * BATCH, (i + 1) * BATCH) } }));
}
/** The ids Roblox took. null: not an answer we understand, so nothing counts as done. An empty {} means nothing failed. */
export function succeeded(sent: readonly number[], v: unknown): number[] | null {
  if (!isObj(v)) return null;
  const failed = v["failedMessages"] ?? (v["failedMessages"] === null ? null : []);
  if (!Array.isArray(failed)) return null;
  const bad = failed.map((f) => isObj(f) ? posId(f["messageId"]) : null);
  return bad.includes(null) ? null : sent.filter((id) => !bad.includes(id));
}

export type Outcome = { done: number[]; failed: number; end: "done" | "partly" | "refused" | "unknown"; error?: unknown };
/** One batch after the other. The first batch that is not taken whole ends it: `done` is only what Roblox said yes to. */
export async function runAction(action: Action, ids: readonly number[], send: (w: Write) => Promise<unknown>, mayHaveWorked: (e: unknown) => boolean): Promise<Outcome> {
  const done: number[] = [];
  for (const w of writes(action, ids)) {
    let ok: number[] | null;
    try { ok = succeeded(w.body.messageIds, await send(w)); } catch (error) { return { done, failed: ids.length - done.length, end: mayHaveWorked(error) ? "unknown" : done.length ? "partly" : "refused", error }; }
    if (!ok) return { done, failed: ids.length - done.length, end: "unknown" };
    done.push(...ok);
    if (ok.length < w.body.messageIds.length) return { done, failed: ids.length - done.length, end: done.length ? "partly" : "refused" };
  }
  return { done, failed: 0, end: "done" };
}
const PAST: Record<Action, string> = { read: "marked read", unread: "marked unread", archive: "archived", unarchive: "moved to your inbox" };
const many = (n: number) => `${n} message${n === 1 ? "" : "s"}`;
export function outcomeText(action: Action, o: Outcome): string {
  const all = o.done.length + o.failed;
  if (o.end === "done") return `${many(all)} ${PAST[action]}`;
  if (o.end === "unknown") return `${o.done.length ? `${o.done.length} of ${all} ${PAST[action]}. ` : ""}Roblox did not answer clearly. It may have worked: refresh to check.`;
  return o.done.length ? `${o.done.length} of ${all} ${PAST[action]}. Roblox refused the rest.` : `Roblox refused this. Nothing was ${PAST[action]}.`;
}

/** The list after an action that worked for `ids`. */
export function applyAction(list: readonly Entry[], action: Action, ids: readonly number[]): Entry[] {
  const hit = new Set(ids);
  return action === "archive" || action === "unarchive" ? list.filter((e) => !hit.has(e.id)) : list.map((e) => hit.has(e.id) ? { ...e, isRead: action === "read" } : e);
}

export function confirmText(action: Action, list: readonly Entry[]): { title: string; lines: string[]; confirm: string; note: string } {
  const what = many(list.length);
  return {
    title: action === "archive" ? `Archive ${what}?` : action === "unarchive" ? `Move ${what} to your inbox?` : `Mark ${what} as ${action}?`,
    lines: list.map((e) => `${e.subject} (${nameOf(e.from)})`), confirm: ACTION_LABEL[action],
    note: action === "archive" ? "They move to your Archive tab; you can move them back." : action === "unarchive" ? "They move back to your Inbox." : "Roblox's unread count changes too.",
  };
}
