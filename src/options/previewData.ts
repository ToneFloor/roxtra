// Real Roblox data for the settings previews: the signed-in account's own avatar, items, community and a game it played.
// Loaded lazily (only once a preview is painted), read-only GETs to roblox.com, kept in memory for this page only (never
// mirrored to storage). Anything that fails (logged out, offline, 429) leaves the bundled sample in place, silently.
import { getCatalogDetails, rbx, thumb } from "../shared/api";
import { classify } from "../shared/outfitMath";
import { K_LAST_USER, readScoped, validUserId, type Area } from "../shared/userScope";

export type Item = { id: number; name: string; img: string | null; price: number | null };
export type Me = {
  id: number; name: string; display: string; head: string | null; body: string | null;
  type: string; colors: string[]; items: Item[]; total: number;
};
export type Game = {
  id: number; name: string; icon: string | null; playing: number; visits: number; favorites: number;
  maxPlayers: number; liked: number | null; updated: string;
};
export type Badge = { name: string; icon: string | null; rarity: number; owned: string | null };
export type Group = { name: string; icon: string | null; members: number; mine: boolean };
type Data = { me: Me; game: Game; badges: Badge[]; group: Group };
type Key = keyof Data;

const opts = { ttl: 600_000, mirror: false, retry429: false } as const;
const got: Partial<Data> = {};
const started = new Map<Key, Promise<unknown>>();
const listeners = new Set<() => void>();
const posId = (v: unknown) => { const n = Number(v); return Number.isSafeInteger(n) && n > 0 ? n : null; };
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
// Items Roblox shows on a hover card: hats, hair, faces, accessories, layered and classic clothing (not body parts or animations).
const SHOWN = new Set([8, 41, 42, 43, 44, 45, 46, 47, 57, 58, 2, 11, 12, 18, 19, 64, 65, 66, 67, 68, 69, 70, 71, 72, 79]);

async function account(): Promise<{ id: number; name: string; display: string } | null> {
  const meta = document.querySelector<HTMLElement>('meta[name="user-data"]');
  if (meta) {
    const id = posId(meta.dataset.userid), name = meta.dataset.name ?? "";
    return id && name ? { id, name, display: meta.dataset.displayname || name } : null;
  }
  if (document.querySelector("#wrap.logged-out, body.logged-out")) return null;
  // The extension's own settings page has no Roblox page to ask. Only check the session once Roxtra has seen a signed-in account.
  if (!validUserId((await chrome.storage.local.get(K_LAST_USER))[K_LAST_USER])) return null;
  const u = await rbx<{ id: number; name: string; displayName: string }>("https://users.roblox.com/v1/users/authenticated", { ttl: 0, retry429: false });
  const id = posId(u?.id);
  return id && u.name ? { id, name: u.name, display: u.displayName || u.name } : null;
}
let who: Promise<Awaited<ReturnType<typeof account>>> | undefined;
const viewer = () => (who ??= account().catch(() => null));

const loaders: { [K in Key]: () => Promise<Data[K] | null> } = {
  async me() {
    const user = await viewer();
    if (!user) return null;
    const av = await rbx<{ playerAvatarType?: string; bodyColor3s?: Record<string, string>; assets?: { id: number; name: string; assetType: { id: number } }[] }>(
      `https://avatar.roblox.com/v2/avatar/users/${user.id}/avatar`, opts);
    const assets = Array.isArray(av?.assets) ? av.assets : [];
    const shown = assets.filter(a => SHOWN.has(a?.assetType?.id)).slice(0, 8);
    const [head, body, prices, ...pics] = await Promise.all([
      thumb("users/avatar-headshot", user.id, "150x150"), thumb("users/avatar", user.id, "150x150"),
      getCatalogDetails(shown.map(a => a.id)).catch(() => new Map()),
      ...shown.map(a => thumb("assets", a.id, "150x150")),
    ]);
    const c3 = av?.bodyColor3s ?? {};
    return {
      ...user, head, body, type: av?.playerAvatarType === "R6" ? "R6" : "R15", total: assets.length,
      colors: ["headColor3", "torsoColor3", "rightArmColor3", "leftArmColor3", "rightLegColor3", "leftLegColor3"]
        .map(k => /^[0-9a-f]{6}$/i.test(c3[k] ?? "") ? "#" + c3[k] : "#a3a2a5"),
      items: shown.map((a, i) => {
        // Same pricing as the outfit cost: Limiteds at their cheapest listing, off-sale items without a price.
        const c = classify(prices.get(a.id));
        return { id: a.id, name: String(a.name ?? ""), img: pics[i], price: c.kind === "free" ? 0 : c.price };
      }),
    };
  },
  async game() {
    const user = await viewer();
    if (!user) return null;
    // The game this account played last (Roxtra's own Playtime log), else its newest favourite.
    const local = await readScoped(chrome.storage.local as unknown as Area, user.id, ["rx.pt.recent"]).catch(() => null);
    const runs = Array.isArray(local?.["rx.pt.recent"]) ? local["rx.pt.recent"] as { u: string; e: number }[] : [];
    let id = posId([...runs].filter(r => posId(r?.u)).sort((a, b) => num(b.e) - num(a.e))[0]?.u);
    if (!id) {
      const fav = await rbx<{ data?: { id: number }[] }>(`https://games.roblox.com/v2/users/${user.id}/favorite/games?accessFilter=2&limit=10&sortOrder=Desc`, opts).catch(() => null);
      id = posId(fav?.data?.[0]?.id);
    }
    if (!id) return null;
    const [info, votes, icon] = await Promise.all([
      rbx<{ data?: Record<string, unknown>[] }>(`https://games.roblox.com/v1/games?universeIds=${id}`, opts),
      rbx<{ data?: { upVotes: number; downVotes: number }[] }>(`https://games.roblox.com/v1/games/votes?universeIds=${id}`, opts).catch(() => null),
      thumb("games/icons", id, "256x256"),
    ]);
    const g = info?.data?.[0];
    if (!g?.name) return null;
    const v = votes?.data?.[0], all = num(v?.upVotes) + num(v?.downVotes);
    return {
      id, name: String(g.name), icon, playing: num(g.playing), visits: num(g.visits), favorites: num(g.favoritedCount),
      maxPlayers: num(g.maxPlayers) || 20, liked: all ? Math.round(num(v?.upVotes) / all * 100) : null, updated: String(g.updated ?? ""),
    };
  },
  async badges() {
    const [user, game] = await Promise.all([viewer(), want("game")]);
    if (!user || !game) return null;
    const list = await rbx<{ data?: { id: number; name: string; statistics?: { winRatePercentage?: number } }[] }>(
      `https://badges.roblox.com/v1/universes/${game.id}/badges?limit=10&sortOrder=Asc`, opts);
    const two = (list?.data ?? []).filter(b => posId(b?.id) && b.name).slice(0, 2);
    if (!two.length) return null;
    const ids = two.map(b => b.id).join(",");
    const [earned, ...icons] = await Promise.all([
      rbx<{ data?: { badgeId: number; awardedDate: string }[] }>(`https://badges.roblox.com/v1/users/${user.id}/badges/awarded-dates?badgeIds=${ids}`, opts).catch(() => null),
      ...two.map(b => thumb("badges/icons", b.id, "150x150")),
    ]);
    return two.map((b, i) => ({
      name: b.name, icon: icons[i], rarity: num(b.statistics?.winRatePercentage) * 100,
      owned: earned?.data?.find(e => e.badgeId === b.id)?.awardedDate ?? null,
    }));
  },
  async group() {
    const user = await viewer();
    if (!user) return null;
    const r = await rbx<{ data?: { group: { id: number; name: string; memberCount: number }; role?: { rank?: number } }[] }>(
      `https://groups.roblox.com/v2/users/${user.id}/groups/roles`, opts);
    // A community the account owns (rank 255) comes first: its card can then name the account as the owner.
    const rows = (r?.data ?? []).filter(x => posId(x?.group?.id) && x.group.name);
    const row = rows.find(x => x.role?.rank === 255) ?? rows[0];
    if (!row) return null;
    const g = row.group;
    const icon = await rbx<{ data?: { state: string; imageUrl: string | null }[] }>(
      `https://thumbnails.roblox.com/v1/groups/icons?groupIds=${g.id}&size=150x150&format=Webp&isCircular=false`, { ...opts, ttl: 0 }).catch(() => null);
    const pic = icon?.data?.[0];
    return { name: g.name, icon: pic?.state === "Completed" ? pic.imageUrl : null, members: num(g.memberCount), mine: row.role?.rank === 255 };
  },
};

function want<K extends Key>(key: K): Promise<Data[K] | null> {
  let p = started.get(key) as Promise<Data[K] | null> | undefined;
  if (!p) {
    p = loaders[key]().catch(() => null).then(v => {
      if (v) { got[key] = v; for (const f of listeners) f(); }
      return v;
    });
    started.set(key, p);
  }
  return p;
}

/** The loaded value, or undefined while it loads or when it is unavailable. Starts the load on first use. */
export function real<K extends Key>(key: K): Data[K] | undefined {
  if (!started.has(key)) void want(key);
  return got[key];
}

/** Called whenever more real data arrives. Returns the unsubscribe function. */
export function onRealData(f: () => void) { listeners.add(f); return () => listeners.delete(f); }

/** Roblox-style short counts: 1.2K, 3.4M, 1.1B. */
export function short(n: number): string {
  const [d, s] = n >= 1e9 ? [1e9, "B"] : n >= 1e6 ? [1e6, "M"] : n >= 1e3 ? [1e3, "K"] : [1, ""];
  const v = n / d;
  return (v >= 100 || d === 1 ? Math.floor(v) : Math.floor(v * 10) / 10) + s;
}
