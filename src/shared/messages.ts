// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. src/main-deferred/chunk-238.js:140-180 (hash routes #!/<tab>?page=, tab list inbox/sent/news/archive, notifications/announcements -> news), 300-460 (tab labels, empty texts, batch actions and their error texts, archive <-> unarchive per tab); src/main-1.js:108900-109170 (privatemessages v1 schemas: messages, announcements, mark-read/mark-unread/archive/unarchive {messageIds} -> {failedMessages}), 109243-109345 (pageNumber = page - 1, pageSize 20, totalPages floor 1, succeeded = sent ids minus failedMessages)
// Clean messages view (messages.view, messages.actions): the pure part. No fetch, no DOM. DELIBERATELY CHANGED from RoGold: opening a
// message never marks it read (RoGold sent mark-read on open); every write is a click on Mark read / Mark unread / Archive / Move to
// inbox, then a confirm listing the messages (content/messages.ts).

export const TABS = ["inbox", "sent", "news", "archive"] as const;
export type Tab = (typeof TABS)[number];
export const PAGE_SIZE = 20;
export const BATCH = 20; // ids per write call (Roblox answers 400 "Too many ids in a batch request" past its limit)
const API = "https://privatemessages.roblox.com/v1/";
const ALIAS: Record<string, Tab> = { notifications: "news", announcements: "news" };

export type Person = { id: number; name: string; display: string };
export type Entry = { id: number; subject: string; body: string; from: Person | null; to: Person | null; created: string; isRead: boolean; isSystem: boolean };
export type Page = { entries: Entry[]; totalPages: number };
export type Action = "read" | "unread" | "archive" | "unarchive";
export type Route = { tab: Tab; page: number };

export const TAB_LABEL: Record<Tab, string> = { inbox: "Inbox", sent: "Sent", news: "News", archive: "Archive" };
export const EMPTY_TEXT: Record<Tab, string> = {
  inbox: "Your inbox is empty.", sent: "You have not sent any messages.", news: "There is no news right now.", archive: "You have no archived messages.",
};
export const ACTION_LABEL: Record<Action, string> = { read: "Mark read", unread: "Mark unread", archive: "Archive", unarchive: "Move to inbox" };

/** "#!/sent?page=2" -> { tab: "sent", page: 2 }. Unknown tabs fall back to the inbox, bad pages to 1. */
export function parseRoute(hash: string): Route {
  const m = /^#!?\/?([a-z]*)(?:\?(.*))?$/i.exec(hash || "");
  const raw = (m?.[1] ?? "").toLowerCase();
  const tab: Tab = (TABS as readonly string[]).includes(raw) ? raw as Tab : ALIAS[raw] ?? "inbox";
  const p = Number(new URLSearchParams(m?.[2] ?? "").get("page"));
  return { tab, page: Number.isSafeInteger(p) && p > 0 ? p : 1 };
}
export const routeHash = (r: Route) => `#!/${r.tab}${r.page > 1 ? `?page=${r.page}` : ""}`;

/** The one GET for a tab page (News is Roblox's announcements list, one page). */
export function listUrl(r: Route): string {
  if (r.tab === "news") return API + "announcements";
  const tab = r.tab === "inbox" ? "Inbox" : r.tab === "sent" ? "Sent" : "Archive";
  return `${API}messages?messageTab=${tab}&pageNumber=${Math.max(0, r.page - 1)}&pageSize=${PAGE_SIZE}`;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
/** Roblox's message body (HTML-ish: <br>, entities) as plain text with its line breaks kept. Never HTML out. */
export function bodyText(html: unknown): string {
  return String(html ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e: string) => {
      const k = e.toLowerCase();
      if (ENT[k]) return ENT[k];
      const code = k.startsWith("#x") ? parseInt(k.slice(2), 16) : k.startsWith("#") ? Number(k.slice(1)) : NaN;
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    })
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
/** First line of the body, for the list row. */
export const snippet = (body: string, max = 90) => { const s = body.replace(/\s+/g, " ").trim(); return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s; };

function person(v: unknown): Person | null {
  const p = v as { id?: unknown; name?: unknown; displayName?: unknown } | null;
  const id = Number(p?.id);
  if (!p || !Number.isSafeInteger(id) || id <= 0) return null;
  const name = typeof p.name === "string" ? p.name : "";
  return { id, name, display: typeof p.displayName === "string" && p.displayName ? p.displayName : name };
}

/** One list answer -> entries (rows without a usable id dropped) and the page count (at least 1). null = not a list answer. */
export function parsePage(json: unknown, tab: Tab): Page | null {
  const coll = (json as { collection?: unknown })?.collection;
  if (!Array.isArray(coll)) return null;
  const entries: Entry[] = [];
  for (const m of coll) {
    const id = Number(m?.id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    entries.push({
      id, subject: bodyText(m?.subject).replace(/\s+/g, " ") || "(no subject)", body: bodyText(m?.body),
      from: person(m?.sender), to: person(m?.recipient), created: typeof m?.created === "string" ? m.created : "",
      isRead: tab === "news" || tab === "sent" ? true : m?.isRead === true, isSystem: m?.isSystemMessage === true,
    });
  }
  const tp = Number((json as { totalPages?: unknown }).totalPages);
  return { entries, totalPages: tab === "news" ? 1 : Number.isSafeInteger(tp) && tp > 0 ? tp : 1 };
}

/** The writes a tab offers (Sent and News have none). */
export function actionsFor(tab: Tab): Action[] {
  if (tab === "inbox") return ["read", "unread", "archive"];
  if (tab === "archive") return ["read", "unread", "unarchive"];
  return [];
}
/** Only the ids this action would change (Mark read skips read ones, and so on). */
export function targets(action: Action, entries: Entry[]): Entry[] {
  if (action === "read") return entries.filter((e) => !e.isRead);
  if (action === "unread") return entries.filter((e) => e.isRead);
  return entries;
}

export type Write = { url: string; body: { messageIds: number[] } };
/** POST requests for an action, BATCH ids each. */
export function writes(action: Action, ids: number[]): Write[] {
  const path = action === "read" ? "mark-read" : action === "unread" ? "mark-unread" : action;
  const out: Write[] = [];
  for (let i = 0; i < ids.length; i += BATCH) out.push({ url: `${API}messages/${path}`, body: { messageIds: ids.slice(i, i + BATCH) } });
  return out;
}
/** The ids Roblox took: what was sent minus its failedMessages. null = the answer is not one we understand (treat all as failed). */
export function succeeded(sent: number[], json: unknown): number[] | null {
  const failed = (json as { failedMessages?: unknown })?.failedMessages;
  if (failed === undefined) return json && typeof json === "object" ? sent.slice() : null; // an empty {} answer: nothing failed
  if (!Array.isArray(failed)) return null;
  const bad = new Set<number>();
  for (const f of failed) { const id = Number(f?.messageId); if (!Number.isSafeInteger(id)) return null; bad.add(id); }
  return sent.filter((id) => !bad.has(id));
}
/** The list after a write that worked for `ids`: read state flipped, or (archive / move to inbox) the rows leave this tab. */
export function applyAction(entries: Entry[], action: Action, ids: number[]): Entry[] {
  const set = new Set(ids);
  if (action === "archive" || action === "unarchive") return entries.filter((e) => !set.has(e.id));
  return entries.map((e) => set.has(e.id) ? { ...e, isRead: action === "read" } : e);
}

/** Confirm text: title, one line per message (subject and sender), the button word. */
export function confirmText(action: Action, list: Entry[]): { title: string; lines: string[]; confirm: string; note: string } {
  const n = list.length;
  const what = `${n} message${n === 1 ? "" : "s"}`;
  const title = action === "read" ? `Mark ${what} as read?` : action === "unread" ? `Mark ${what} as unread?`
    : action === "archive" ? `Archive ${what}?` : `Move ${what} to your inbox?`;
  const note = action === "archive" ? "They move to your Archive tab; you can move them back." : action === "unarchive" ? "They move back to your Inbox." : "Roblox's unread count changes too.";
  return { title, lines: list.map((e) => `${e.subject} (${e.from ? e.from.display || e.from.name : "Roblox"})`), confirm: ACTION_LABEL[action], note };
}
