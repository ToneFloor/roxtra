// Derived from RoGold v2.1.2 (Alrovi ApS), used with the owner's permission; not covered by Roxtra's GPL grant. Roxtra-ref/rogold-deob/src/main-1.js:175060-175160 (Nz: inbox page 1, unseen + unread only, Roblox's own trade system messages skipped while trade notifications are on, "Message from {{displayName}} (@{{username}})", "{{subject}} - {{body}}" with the HTML body as text), 109158-109172 (privatemessages /v1/messages/unread/count)
// New-message notifications: pure part (no fetch, no chrome.*), unit-tested in test/unit/msgnotify.test.mjs; the polling lives in
// background/notify.ts on the existing 5-minute alarm. DELIBERATELY CHANGED: RoGold read the inbox every 30 s from an open tab;
// Roxtra asks for the unread COUNT once per wake and reads the first inbox page only when that count rose (or every 6th wake).

export const K_MSG = "rx.nt.msg";      // per account: { ready, count, seen ids, wake }
export const MAX_SEEN_MSG = 200;
export const SYSTEM_SENDER = 1;        // RoGold oL: Roblox's own account id sends system messages
export const INBOX = "https://privatemessages.roblox.com/v1/messages?messageTab=inbox&pageNumber=0&pageSize=20";
export const UNREAD = "https://privatemessages.roblox.com/v1/messages/unread/count";

export type Msg = { id: number; subject: string; body: string; senderId: number; sender: string; display: string; isRead: boolean; isSystem: boolean };
export type MsgState = { ready: boolean; count: number; seen: number[]; wake: number };
export const EMPTY_MSG: MsgState = { ready: false, count: -1, seen: [], wake: 0 };

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };
/** HTML message body as one line of plain text (the worker has no DOMParser). */
export function plainText(html: unknown, max = 180): string {
  const s = String(html ?? "")
    .replace(/<br\s*\/?>|<\/p>/gi, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(#\d+|#x[0-9a-f]+|\w+);/gi, (m, e: string) => {
      const k = e.toLowerCase();
      if (ENT[k]) return ENT[k];
      const code = k.startsWith("#x") ? parseInt(k.slice(2), 16) : k.startsWith("#") ? Number(k.slice(1)) : NaN;
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    })
    .replace(/\s+/g, " ").trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s;
}

/** The inbox page -> messages (rows without an id dropped). */
export function parseInbox(json: unknown): Msg[] | null {
  const coll = (json as { collection?: unknown })?.collection;
  if (!Array.isArray(coll)) return null;
  const out: Msg[] = [];
  for (const m of coll) {
    const id = Number(m?.id);
    if (!Number.isSafeInteger(id) || id <= 0) continue;
    const s = m?.sender ?? {};
    out.push({
      id, subject: plainText(m?.subject, 120), body: plainText(m?.body), senderId: Number(s?.id) || 0,
      sender: typeof s?.name === "string" ? s.name : "", display: typeof s?.displayName === "string" ? s.displayName : "",
      isRead: m?.isRead === true, isSystem: m?.isSystemMessage === true,
    });
  }
  return out;
}

/** RoGold l: a Roblox system message about a trade (already announced by trade notifications). */
export const isTradeSystem = (m: Msg) => m.isSystem && m.senderId === SYSTEM_SENDER && /\btrade\b/i.test(m.subject);

/** Read the inbox this wake? Always before the first baseline, when the unread count rose, and every `every`-th wake while unread > 0. */
export function needsInbox(st: MsgState, count: number, wake: number, every = 6): boolean {
  if (!st.ready) return true;
  if (count <= 0) return false;
  return count > st.count || wake % every === 0;
}

/** New unread messages since the baseline. The first read only records what is there (no flood of old mail). */
export function newMessages(st: MsgState, inbox: Msg[], skipTrades: boolean): { fresh: Msg[]; seen: number[] } {
  const seen = new Set(st.seen);
  const fresh = st.ready ? inbox.filter((m) => !m.isRead && !seen.has(m.id) && !(skipTrades && isTradeSystem(m))) : [];
  const all = [...inbox.map((m) => m.id), ...st.seen.filter((id) => !inbox.some((m) => m.id === id))];
  return { fresh, seen: [...new Set(all)].slice(0, MAX_SEEN_MSG) };
}

/** Notification text (RoGold's wording). The id's "pm" type opens the inbox (shared/notify.ts clickUrl). */
export function messageNote(m: Msg, now: number, idPrefix = "rxn:"): { id: string; title: string; message: string } {
  const who = m.isSystem ? "Roblox" : m.display && m.sender && m.display !== m.sender ? `${m.display} (@${m.sender})` : m.display || m.sender || "someone";
  const message = [m.subject, m.body].filter(Boolean).join(" - ") || "New message";
  return { id: `${idPrefix}pm:${m.id}:${now}`, title: `Message from ${who}`, message };
}
