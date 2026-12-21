// The signed-in account's own avatar, items, game, badges and community, for the examples. Read only, asked for when an example needs it, and
// kept in memory for this page. What fails or can't be read stays unknown: the example keeps its sample.
export type Item = { readonly name: string; readonly img: string | null; /** null: off sale, or not known. */ readonly price: number | null };
export type Me = { readonly id: number; readonly name: string; readonly display: string; readonly head: string | null; readonly body: string | null; readonly type: "R6" | "R15"; readonly colors: readonly string[]; readonly items: readonly Item[]; readonly total: number };
export type Game = { readonly id: number; readonly name: string; readonly icon: string | null; readonly playing: number; readonly visits: number; readonly favorites: number; readonly maxPlayers: number; readonly liked: number | null; readonly updated: number };
export type BadgeRow = { readonly name: string; readonly icon: string | null; readonly rarity: number; readonly owned: string | null };
export type Group = { readonly name: string; readonly icon: string | null; readonly members: number; readonly mine: boolean };
export type Data = { me: Me; game: Game; badges: readonly BadgeRow[]; group: Group };

export type Viewer = { readonly id: number; readonly name: string; readonly display: string };
/** What the examples need from the page around them. */
export type Ask = {
  /** null: nobody is signed in. Rejects when it can't be known right now. */
  viewer(): Promise<Viewer | null>;
  read<T>(url: string, o: { parse(raw: unknown): T; body?: unknown }): Promise<T>;
  thumb(kind: "users/avatar-headshot" | "users/avatar" | "assets" | "games/icons" | "badges/icons" | "groups/icons", id: number): Promise<string | null>;
  /** The universe this account played last by ROXTRA's own log, if any. */
  lastPlayed(uid: number): Promise<number | null>;
};

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw => (v && typeof v === "object" ? v as Raw : {});
export const posId = (v: unknown): number | null => { const n = typeof v === "string" ? Number(v) : v; return typeof n === "number" && Number.isSafeInteger(n) && n > 0 ? n : null; };
const text = (v: unknown, max = 100) => (typeof v === "string" ? v.slice(0, max) : "");
const need = (v: unknown): number => { if (typeof v !== "number" || !Number.isFinite(v)) throw new Error("not a number"); return v; };
const rows = (raw: unknown): Raw[] => { const d = obj(raw)["data"]; if (!Array.isArray(d)) throw new Error("not a list"); return d.map(obj); };

/** Hats, hair, faces, accessories, clothes: what a hover card shows. No body parts, no animations. */
const WORN = new Set([2, 8, 11, 12, 18, 19, 41, 42, 43, 44, 45, 46, 47, 57, 58, 64, 65, 66, 67, 68, 69, 70, 71, 72, 79]);
const BODY = ["headColor3", "torsoColor3", "rightArmColor3", "leftArmColor3", "rightLegColor3", "leftLegColor3"];

export function parseAvatar(raw: unknown): { type: "R6" | "R15"; colors: string[]; total: number; worn: { id: number; name: string }[] } {
  const o = obj(raw), assets = o["assets"], c = obj(o["bodyColor3s"]);
  if (!Array.isArray(assets)) throw new Error("not an avatar");
  return {
    type: o["playerAvatarType"] === "R6" ? "R6" : "R15", total: assets.length,
    colors: BODY.map((k) => { const v = text(c[k]); return /^[0-9a-f]{6}$/i.test(v) ? `#${v}` : "#a3a2a5"; }),
    worn: assets.map(obj).flatMap((a) => { const id = posId(a["id"]); return id && WORN.has(Number(obj(a["assetType"])["id"])) ? [{ id, name: text(a["name"]) }] : []; }).slice(0, 8),
  };
}
/** id to price: 0 is free, a missing one is unknown or off sale. Limiteds count at their cheapest copy. */
export function parsePrices(raw: unknown): Map<number, number> {
  const out = new Map<number, number>();
  for (const d of rows(raw)) {
    const id = posId(d["id"]), p = d["lowestPrice"] ?? d["price"] ?? (d["priceStatus"] === "Free" ? 0 : null);
    if (id && typeof p === "number" && p >= 0 && d["isOffSale"] !== true && d["priceStatus"] !== "Off Sale") out.set(id, p);
  }
  return out;
}
export function parseGame(raw: unknown): Omit<Game, "icon" | "liked"> | null {
  const g = rows(raw)[0];
  if (!g) return null;
  const id = posId(g["id"]), name = text(g["name"]);
  return id && name ? { id, name, playing: need(g["playing"]), visits: need(g["visits"]), favorites: need(g["favoritedCount"]), maxPlayers: need(g["maxPlayers"]), updated: Date.parse(text(g["updated"])) } : null;
}
export function parseLiked(raw: unknown): number | null {
  const v = rows(raw)[0], up = need(v?.["upVotes"]), all = up + need(v?.["downVotes"]);
  return all ? Math.round((up / all) * 100) : null;
}
/** A community of their own comes first: then the example can say who owns it. */
export function parseGroups(raw: unknown): { id: number; name: string; members: number; mine: boolean } | null {
  const all = rows(raw).flatMap((r) => { const g = obj(r["group"]), id = posId(g["id"]), name = text(g["name"]); return id && name ? [{ id, name, members: need(g["memberCount"]), mine: obj(r["role"])["rank"] === 255 }] : []; });
  return all.find((g) => g.mine) ?? all[0] ?? null;
}

export function createData(ask: Ask, changed: () => void) {
  const got: Partial<Data> = {}, busy = new Map<keyof Data, Promise<unknown>>(), failed = new Map<keyof Data, number>(), settled = new Set<keyof Data>();
  let who: Promise<Viewer | null> | null = null;
  /** A failed look is not kept: the next example asks again. */
  const viewer = () => { if (!who) { who = ask.viewer(); who.catch(() => { who = null; }); } return who; };
  const softly = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

  const load: { [K in keyof Data]: (v: Viewer) => Promise<Data[K] | null> } = {
    async me(v) {
      const a = await ask.read(`https://avatar.roblox.com/v2/avatar/users/${v.id}/avatar`, { parse: parseAvatar });
      const [head, body, prices, ...pics] = await Promise.all([
        softly(ask.thumb("users/avatar-headshot", v.id)), softly(ask.thumb("users/avatar", v.id)),
        a.worn.length ? softly(ask.read("https://catalog.roblox.com/v1/catalog/items/details", { parse: parsePrices, body: { items: a.worn.map((w) => ({ itemType: "Asset", id: w.id })) } })) : null,
        ...a.worn.map((w) => softly(ask.thumb("assets", w.id))),
      ]);
      return { ...v, head, body, type: a.type, colors: a.colors, total: a.total, items: a.worn.map((w, i) => ({ name: w.name, img: pics[i] ?? null, price: prices?.get(w.id) ?? null })) };
    },
    async game(v) {
      const id = await softly(ask.lastPlayed(v.id)) ?? await ask.read(`https://games.roblox.com/v2/users/${v.id}/favorite/games?accessFilter=2&limit=10&sortOrder=Desc`, { parse: (r) => posId(rows(r)[0]?.["id"]) });
      if (!id) return null;
      const [g, liked, icon] = await Promise.all([ask.read(`https://games.roblox.com/v1/games?universeIds=${id}`, { parse: parseGame }), softly(ask.read(`https://games.roblox.com/v1/games/votes?universeIds=${id}`, { parse: parseLiked })), softly(ask.thumb("games/icons", id))]);
      return g && { ...g, liked, icon };
    },
    async badges(v) {
      const g = await want("game");
      if (!g) return null;
      const list = (await ask.read(`https://badges.roblox.com/v1/universes/${g.id}/badges?limit=10&sortOrder=Asc`, { parse: (r) => rows(r).flatMap((b) => { const id = posId(b["id"]), name = text(b["name"]); return id && name ? [{ id, name, rarity: need(obj(b["statistics"])["winRatePercentage"]) * 100 }] : []; }) })).slice(0, 2);
      if (!list.length) return null;
      const [dates, ...icons] = await Promise.all([
        ask.read(`https://badges.roblox.com/v1/users/${v.id}/badges/awarded-dates?badgeIds=${list.map((b) => b.id).join(",")}`, { parse: (r) => new Map(rows(r).map((d) => [posId(d["badgeId"]), text(d["awardedDate"])])) }),
        ...list.map((b) => softly(ask.thumb("badges/icons", b.id))),
      ]);
      return list.map((b, i) => ({ name: b.name, rarity: b.rarity, icon: icons[i] ?? null, owned: dates.get(b.id) || null }));
    },
    async group(v) {
      const g = await ask.read(`https://groups.roblox.com/v2/users/${v.id}/groups/roles`, { parse: parseGroups });
      return g && { name: g.name, members: g.members, mine: g.mine, icon: await softly(ask.thumb("groups/icons", g.id)) };
    },
  };
  function want<K extends keyof Data>(key: K): Promise<Data[K] | null> {
    let p = busy.get(key) as Promise<Data[K] | null> | undefined;
    if (!p) {
      p = viewer().then((v) => (v ? load[key](v) : null)).then((x) => { if (x) { got[key] = x; } failed.delete(key); settled.add(key); changed(); return x; }, () => { busy.delete(key); failed.set(key, Date.now()); changed(); return null; });
      busy.set(key, p);
    }
    return p;
  }
  return {
    /** The data, "wait" while it is on its way for the first time, or null: use the sample. */
    get<K extends keyof Data>(key: K): Data[K] | "wait" | null {
      const have = got[key];
      if (have) return have as Data[K];
      if (busy.has(key)) return settled.has(key) ? null : "wait";
      if (Date.now() - (failed.get(key) ?? 0) < 30_000) return null; // it just failed: not again on every pointer movement
      void want(key);
      return "wait";
    },
  };
}
export type AccountData = ReturnType<typeof createData>;

/** 1.2K, 3.4M, 1.1B, cut off and never rounded up. */
export function short(n: number): string {
  const [d, s] = n >= 1e9 ? [1e9, "B"] : n >= 1e6 ? [1e6, "M"] : n >= 1e3 ? [1e3, "K"] : [1, ""];
  const v = n / (d as number);
  return (v >= 100 || d === 1 ? Math.floor(v) : Math.floor(v * 10) / 10) + (s as string);
}
