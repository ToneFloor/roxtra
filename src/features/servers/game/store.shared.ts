// The servers this page knows: one copy for the list, the quick join menu and the dice. Roblox allows about 3 public server lists a minute, so
// only one request runs at a time and everybody shares the wait after a "too many".
import type { Ctx } from "../../../core";
import { many } from "../../../core/format";
import { person } from "../../../core/lookups";
import { ApiError, read, whoIs } from "../../../core/net";
import { adopt, readFor, updateFor, watchFor } from "../../../core/store";
import type { JoinOptions, JoinResult } from "../launch/guard";
import type { JoinTarget } from "../launch/uri";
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
  /** The quick join that is under way. */
  joining: Promise<boolean> | null = null;
  /** The server it looks for, when another button than Play started it. */
  found: Promise<string | null> | null = null;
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
  /** A press on a quick join button would do nothing now. A list on its way does not count: quickJoin waits for it. */
  get locked(): boolean { return !!this.joining || this.wait > 0; }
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
    await Promise.allSettled(got.friends.flatMap((s) => s.friends).filter((f) => !f.name).map(async (f) => { f.name = (await person(ctx, f.id!))?.displayName ?? ""; }));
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
/** Join one server of this page. Call it inside the press: a lookup goes in as a promise. `any`: when it finds none, Roblox picks the server. Rejects when the
 *  launcher file did not come: the caller says so (`oops`). */
export async function goTo(ctx: Ctx, store: ServerStore, server: string | Promise<string | null>, press: JoinOptions["press"], any = false): Promise<JoinResult> {
  const started = Date.now(), { placeId } = store, { join } = await import("../launch/join");
  const to = (id: string | null): JoinTarget | null => ctx.signal.aborted ? null /* left, or switched off */ : id ? { kind: "server", placeId, jobId: id } : any ? { kind: "public", placeId } : null;
  return join(typeof server === "string" ? to(server) : server.then(to), { press, started,
    notice: (t) => t.kind !== "server" ? { kind: "auto", title: gameName() }
      : { kind: "server", title: gameName(), region: store.region?.(t.jobId) ?? "", names: ctx.get("servers.friends") ? store.friends?.find((f) => f.id === t.jobId)?.friends.map((f) => f.name) ?? [] : [] },
    opened: (t) => { if (t.kind === "server" && ctx.get("servers.recent")) void remember(ctx, placeId, t.jobId).catch(() => { /* joining still works */ }); } });
}
/** A short message, for where no line of ours is in sight. */
export const shout = (text: string): void => void import("../launch/join").then((j) => j.say(text), () => { /* without that file the join fails too, and says so */ });

/** Pick a server and join it, with one request at most. A list on its way is waited for, 3 seconds at most: the click counts for 5. A second press meanwhile is the
 *  same join. `tell`: what is going on, in words for the user: a list is asked for, a server was found, or nothing starts. `play`: Play itself, which goes where Roblox
 *  puts you when no server is found, or none within 3 seconds. While another button looks, it goes on with that lookup, and the older join opens nothing any more
 *  (guard.ts). Resolves false when nothing was started, rejects like goTo. */
export function quickJoin(ctx: Ctx, store: ServerStore, what: Quick, n: number, press: JoinOptions["press"], tell: (text: string, now: "asks" | "goes" | "fails") => void, play = false): Promise<boolean> {
  let said = "", mine: Promise<boolean> | null = null;
  const say = (text: string, now: Parameters<typeof tell>[1] = "fails") => { if (text !== said && !ctx.signal.aborted && (!mine || store.joining === mine)) tell(said = text, now); }, asks = () => say("Looking up servers…", "asks");
  const pick = async (): Promise<string | null> => {
    const look = (ask: boolean) => plan(what, n, store.lists, store.friends ?? [], Date.now(), ask, store.friendsAt);
    let p = look(!store.wait);
    if (p.need && store.wait) say(store.waitText);
    else if (p.need) {
      asks();
      const old = p.pick;
      try { await store.load(ctx, p.need.kind, p.need.fresh); p = { ...look(false), need: null }; }
      catch (e) { if (!old) { say(e instanceof ApiError && e.status === 429 ? store.waitText : "Couldn't load servers"); return null; } p = { pick: old, need: null }; }
      if (ctx.signal.aborted) return null; // switched off, or the page was left
    }
    if (!p.pick) { if (!p.need) say(noServer(what, n, !!store.lists.Asc?.cursor)); return null; }
    say(`Joining a ${p.pick.playing} / ${p.pick.max} server…`, "goes");
    return p.pick.id;
  };
  const turn = async (): Promise<string | null> => {
    if (store.busy) { asks(); await new Promise<void>((go) => { const off = store.on(ctx, () => { if (!store.busy) { off(); go(); } }); setTimeout(go, 3000); }); }
    let id: string | null = null;
    if (!ctx.signal.aborted && !await store.alone(async () => { id = await pick(); })) say("Servers are still loading. Try again.");
    return id;
  };
  const older = play ? store.found : null;
  if (!store.joining || older) {
    if (older && store.busy) asks();
    const found = older ?? turn(); store.found = play ? null : found;
    mine = store.joining = goTo(ctx, store, play ? Promise.race([found, new Promise<null>((go) => { setTimeout(go, 3000, null); })]) : found, press, play).then((r) => r !== "none").finally(() => { if (store.joining === mine) store.joining = store.found = null; store.tell(); });
    store.tell();
  }
  return store.joining;
}
