// The servers this page knows: one copy for the list, the quick join menu and the dice. Roblox allows about 3 public server lists a minute, so
// only one request runs at a time and everybody shares the wait after a "too many".
import type { Ctx } from "../../../core";
import { many } from "../../../core/format";
import { ApiError, read, whoIs } from "../../../core/net";
import { adopt, readFor, updateFor, watchFor } from "../../../core/store";
import type { JoinOptions, JoinResult } from "../launch/guard";
import { normalizeFriendServers, normalizeServers, rows, type FriendServer, type Srv } from "./model.shared";
import { everything, noServer, plan, type Kind, type Lists, type Quick } from "./plan";
import { addRecent, openRecent, RECENT_KEY, type RecentState } from "./recent.model";

type Page = { servers: Srv[]; tokens: [string, string[]][]; cursor: string | null };
const parsePage = (raw: unknown): Page => {
  const o = raw as { data?: unknown; nextPageCursor?: unknown } | null;
  if (!o || !Array.isArray(o.data)) throw new Error("Not a server list");
  return { servers: normalizeServers(o.data), tokens: tokensOf(o.data), cursor: typeof o.nextPageCursor === "string" && o.nextPageCursor ? o.nextPageCursor : null };
};
const tokensOf = (data: unknown): [string, string[]][] => rows(data).flatMap((o) => typeof o["id"] === "string" && Array.isArray(o["playerTokens"])
  ? [[o["id"], o["playerTokens"].filter((t): t is string => typeof t === "string").slice(0, 5)] as [string, string[]]] : []);

export class ServerStore {
  lists: Lists = {};
  /** null: not known, because nobody asked or Roblox did not answer. */
  friends: FriendServer[] | null = null;
  friendsAt = 0;
  /** The first five players of a server, as Roblox's own tokens for their pictures. */
  readonly tokens = new Map<string, string[]>();
  /** What a server's region is, once the region part knows it. */
  region: ((id: string) => string) | null = null;
  busy = false;
  #until = 0;
  readonly #seen = new Set<() => void>();
  constructor(readonly placeId: number) {}

  /** `run` after anything changed. */
  on(ctx: Pick<Ctx, "undo">, run: () => void): () => void { const off = () => { this.#seen.delete(run); }; this.#seen.add(run); ctx.undo(off); return off; }
  /** The same, and `tick` once a second while Roblox makes us wait. The first one to see the end tells everybody, so all buttons come back together. */
  watch(ctx: Pick<Ctx, "undo" | "every">, run: () => void, tick = run): () => void {
    let stop: (() => void) | null = null;
    const go = () => { run(); if (this.wait) stop ??= ctx.every(1000, () => { if (this.wait) tick(); else this.tell(); }); else { stop?.(); stop = null; } };
    const off = this.on(ctx, go);
    go();
    return () => { off(); stop?.(); };
  }
  tell(): void { for (const run of [...this.#seen]) run(); }
  /** Seconds until Roblox takes another list request. */
  get wait(): number { return Math.max(0, Math.ceil((this.#until - Date.now()) / 1000)); }
  get waitText(): string { return `Roblox is limiting requests. Try again in ${many(this.wait, "second")}.`; }
  get all(): Srv[] { return everything(this.lists, this.friends ?? [], this.friendsAt); }

  /** One at a time. false: something else is running. */
  async alone(run: () => Promise<void>): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true; this.tell();
    try { await run(); } finally { this.busy = false; this.tell(); }
    return true;
  }
  /** One request. `fresh`: from the start, else the next page. Rejects with ApiError. */
  async load(ctx: Ctx, kind: Kind, fresh: boolean): Promise<void> {
    const had = fresh ? undefined : this.lists[kind], cursor = had?.cursor ?? "";
    const url = `https://games.roblox.com/v1/games/${this.placeId}/servers/Public?sortOrder=${kind === "Asc" ? "Asc" : "Desc"}&limit=100&excludeFullGames=${kind === "Open"}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const p = await this.limited(read(ctx, url, { parse: parsePage, maxAge: fresh ? 0 : 60_000, retry: false }));
    for (const [id, t] of p.tokens) this.tokens.set(id, t);
    const known = new Map(this.all.map((s) => [s.id, s])); // the list gets a new time: its first pages take the newest numbers along
    const next = cursor && had ? [...new Map([...had.servers.map((s) => known.get(s.id) ?? s), ...p.servers].map((s) => [s.id, s])).values()] : p.servers;
    this.lists = { ...this.lists, [kind]: { servers: next, cursor: p.cursor, at: Date.now() } };
  }
  /** Rejects when Roblox did not answer: the friends we knew stay. */
  async loadFriends(ctx: Ctx): Promise<void> {
    const url = `https://games.roblox.com/v1/games/${this.placeId}/servers/Friend?limit=100`;
    const got = await read(ctx, url, { private: true, maxAge: 0, retry: false, parse: (raw) => { const p = parsePage(raw); return { ...p, friends: normalizeFriendServers((raw as { data: unknown }).data) }; } });
    for (const [id, t] of got.tokens) this.tokens.set(id, t);
    this.friends = got.friends; this.friendsAt = Date.now();
  }
  async limited<T>(p: Promise<T>): Promise<T> {
    try { return await p; } catch (e) {
      if (e instanceof ApiError && e.status === 429) { this.#until = Date.now() + Math.max(1, e.retryAfter ?? 30) * 1000; this.tell(); }
      throw e;
    }
  }
}
let current: ServerStore | null = null;
/** The store of this game page. */
export function serverStore(ctx: Ctx): ServerStore | null {
  const place = ctx.page.id;
  if (!place) return null;
  if (current?.placeId !== place) current = new ServerStore(place);
  return current;
}

export const gameName = () => document.querySelector(".game-title-container h1, .game-name")?.textContent?.trim() ?? "";
// ── this account's saved lists. 0.7 kept both without an account: the first one seen here gets them, once ──
export const SAVED = { recent: RECENT_KEY, private: "roxtra.servers.private" } as const;
type Saved = (typeof SAVED)[keyof typeof SAVED];
const ready = (uid: number) => adopt(uid, "sv", [SAVED.recent, SAVED.private]);
export async function readSaved<T>(uid: number, key: Saved, open: (raw: unknown) => T): Promise<T> { await ready(uid); return open((await readFor(uid, [key]))[key]); }
/** `edit` gets what is stored now, also from another tab. `open` throws on something unreadable: then nothing is written. */
export async function changeSaved<T>(uid: number, key: Saved, open: (raw: unknown) => T, edit: (now: T) => T): Promise<void> {
  await ready(uid);
  await updateFor(uid, [key], (have) => { const now = open(have[key]), next = edit(now); return next === now ? null : { [key]: next }; });
}
export const watchSaved = (uid: number, key: Saved, run: (raw: unknown) => void): (() => void) => watchFor(uid, [key], (now) => run(now[key]));

async function remember(ctx: Ctx, placeId: number, serverId: string): Promise<void> {
  const uid = await whoIs(ctx);
  if (uid) await changeSaved<RecentState>(uid, SAVED.recent, openRecent, (now) => addRecent(now, placeId, serverId, Date.now()));
}
/** Join one server of this page. Call it inside the press: a lookup goes in as a promise. Rejects when the launcher file did not come: the caller says so (`oops`). */
export async function goTo(ctx: Ctx, store: ServerStore, server: string | Promise<string | null>, press: JoinOptions["press"]): Promise<JoinResult> {
  const started = Date.now(), { placeId } = store;
  const target = Promise.resolve(server).then((id) => id ? { kind: "server" as const, placeId, jobId: id } : null);
  const { join } = await import("../launch/join");
  return join(target, { press, started, notice: (t) => {
    const id = t.kind === "server" ? t.jobId : "";
    if (ctx.get("servers.recent")) void remember(ctx, placeId, id).catch(() => { /* joining still works */ });
    return { kind: "server", title: gameName(), region: store.region?.(id) ?? "", names: ctx.get("servers.friends") ? store.friends?.find((f) => f.id === id)?.friends.map((f) => f.name) ?? [] : [] };
  } });
}

/** Pick a server and join it, with one request at most. `tell`: what is going on, in words for the user. Resolves false when nothing was started, rejects like goTo. */
export async function quickJoin(ctx: Ctx, store: ServerStore, what: Quick, n: number, press: JoinOptions["press"], tell: (text: string, failed: boolean) => void): Promise<boolean> {
  if (store.busy) return false;
  const say = (text: string, failed = true) => { if (!ctx.signal.aborted) tell(text, failed); };
  const pick = async (): Promise<string | null> => {
    const look = (ask: boolean) => plan(what, n, store.lists, store.friends ?? [], Date.now(), ask, store.friendsAt);
    let p = look(!store.wait);
    if (p.need && store.wait) say(store.waitText);
    else if (p.need) {
      say("Looking up servers…", false);
      const old = p.pick;
      try { await store.load(ctx, p.need.kind, p.need.fresh); p = { ...look(false), need: null }; }
      catch (e) { if (!old) { say(e instanceof ApiError && e.status === 429 ? store.waitText : "Couldn't load servers."); return null; } p = { pick: old, need: null }; }
    }
    if (!p.pick) { if (!p.need) say(noServer(what, n, !!store.lists.Asc?.cursor)); return null; }
    say(`Joining a ${p.pick.playing} / ${p.pick.max} server…`, false);
    return p.pick.id;
  };
  let done = false;
  await store.alone(async () => { const r = await goTo(ctx, store, pick(), press); done = r !== "none"; });
  return done;
}
