// What our script on /my/avatar and the framed editor say to each other. The page around the frame could send these too, so nothing here can change the account:
// the frame takes its code and the account number from it, and the worker checks both again.
/** Page to frame. `me`: the account the page shows. `tester`: the UGC Tester can be opened. */
export type Hello = { rxEditor: "open"; token: string; me: number; theme: "dark" | "light"; tester: boolean };
/** Page to frame: whether that place can be seen. Only our script knows the code. */
export type Seen = { rxEditor: "seen"; token: string; id: number; ok: boolean };
/** Frame to page. */
export type Say = { rxEditor: "ready" } | { rxEditor: "fail"; why: string } | /** The avatar could not be read, `why` in one sentence for the user. */ { rxEditor: "unread"; why: string } | { rxEditor: "saved" } | { rxEditor: "roblox" }
  /** Where a bar with a button that sends is now: left, top, width, height. null: gone. */
  | { rxEditor: "bar"; id: number; at: [number, number, number, number] | null }
  | { rxEditor: "tester"; items: { id: number; kind: "asset" | "bundle" }[] };
export function readHello(v: unknown): Hello | null {
  const m = v as Partial<Hello> | null;
  return m && typeof m === "object" && m.rxEditor === "open" && typeof m.token === "string" && /^[0-9a-f]{32}$/.test(m.token) && Number.isSafeInteger(m.me) && m.me! > 0
    ? { rxEditor: "open", token: m.token, me: m.me!, theme: m.theme === "light" ? "light" : "dark", tester: m.tester === true } : null;
}
export function readSeen(v: unknown, token: string): Seen | null {
  const m = v as Partial<Seen> | null;
  return m && typeof m === "object" && m.rxEditor === "seen" && m.token === token && Number.isSafeInteger(m.id) ? { rxEditor: "seen", token, id: m.id!, ok: m.ok === true } : null;
}
export function readSay(v: unknown): Say | null {
  const m = v as { rxEditor?: unknown; why?: unknown; items?: unknown } | null;
  if (!m || typeof m !== "object") return null;
  if (m.rxEditor === "ready" || m.rxEditor === "saved" || m.rxEditor === "roblox") return { rxEditor: m.rxEditor };
  if (m.rxEditor === "fail" || m.rxEditor === "unread") return { rxEditor: m.rxEditor, why: String(m.why ?? "").slice(0, 300) };
  if (m.rxEditor === "bar") {
    const { id, at } = m as { id?: unknown; at?: unknown };
    if (!Number.isSafeInteger(id)) return null;
    if (at === null) return { rxEditor: "bar", id: id as number, at };
    return Array.isArray(at) && at.length === 4 && at.every((n) => Number.isFinite(n) && n >= 0) ? { rxEditor: "bar", id: id as number, at: at as [number, number, number, number] } : null;
  }
  if (m.rxEditor !== "tester" || !Array.isArray(m.items)) return null;
  const items = m.items.slice(0, 50).flatMap((x: unknown) => { const i = x as { id?: unknown; kind?: unknown } | null; return i && Number.isSafeInteger(i.id) && (i.id as number) > 0 && (i.kind === "asset" || i.kind === "bundle") ? [{ id: i.id as number, kind: i.kind as "asset" | "bundle" }] : []; });
  return { rxEditor: "tester", items };
}
