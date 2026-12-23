// The brain of "equip multiple accessories": knows what is worn and what Roblox's editor believes, and answers "send this instead".
// stack.early.ts holds the request in the page's world and asks; stack.feature.ts connects the two. Nothing is requested here.
import { caps, merge, typeIn, type Item } from "./merge";
import { isObj } from "./types";

/** k 1: an answer the editor got (avatar, rules, its item lists, an item worn another way). k 2: the answer to a save; x: our list was the one sent. */
export type Heard = { k: 1 | 2; n: number; u: string; s: number; t: string; x: boolean };
/** A save that waits for us. */
export type Asked = { n: number; b: string };
const MAX_TEXT = 2_000_000;
/** What the page's world says, checked. Roblox's scripts can write here too: at worst they change what they could send themselves. */
export function readMessage(detail: unknown): Heard | Asked | null {
  const m = typeof detail === "string" && detail.length <= MAX_TEXT ? parse(detail) : null, text = (v: unknown): v is string => typeof v === "string", num = Number.isSafeInteger;
  if (!isObj(m) || !num(m["n"]) || !text(m["u"])) return null;
  if (text(m["b"])) return { n: m["n"] as number, b: m["b"] };
  return (m["k"] === 1 || m["k"] === 2) && num(m["s"]) && text(m["t"]) && typeof m["x"] === "boolean" ? m as Heard : null;
}

const parse = (t: string): unknown => { try { return JSON.parse(t); } catch { return null; } };
/** All of it or nothing: a row we can't read would be a row we take off. */
const list = (x: unknown): Item[] | null => Array.isArray(x) && x.every((a) => isObj(a) && Number.isSafeInteger(a["id"])) ? x as Item[] : null;
/** v1 and v2 answer { assets }, v4 { avatarModel: { assets } }. */
const wornIn = (j: unknown): Item[] | null => { const o = isObj(j) ? j : {}, m = o["avatarModel"]; return list((isObj(m) ? m["assets"] : undefined) ?? o["assets"]); };
const good = (s: number) => s >= 200 && s < 300;
const RETRY = 5_000, CLICK = 4_000, OLD = 10_000;

export type Seen = { ids: number[]; /** Roblox's editor believes something else: its check marks are wrong. */ stale: boolean; /** We corrected its last save. */ fixed: boolean };
export function makeStacker(o: { /** What is worn, from Roblox. null: could not be read. */ reread(): Promise<Item[] | null>; seen(s: Seen): void; now?(): number }) {
  const now = o.now ?? Date.now, types = new Map<number, number>(), sent = new Map<number, { body: string; out: string; fixed: boolean }>();
  let truth: Item[] | null = null, planned: Item[] | null = null /* the truth after the newest save, if Roblox takes it */, save = -1, turn = 0, truthAt = 0, rv: number[] | null = null, rules: unknown = null, click: [number, number] | null = null;
  const late = new Set<number>(); // saves that wait for a read
  let last: { body: string; out: string; fixed: boolean; at: number } | null = null, reading: Promise<void> | null = null;

  const learnTypes = (l: readonly Item[]) => { for (const a of l) { const t = typeIn(a); if (t !== undefined) types.set(a.id, t); } };
  /** `rv` is what the editor last SENT. A later read does not mean it took that list over: only its first read counts. */
  const learn = (l: Item[]) => { learnTypes(l); truth = l; truthAt = now(); rv ??= l.map((a) => a.id); };
  const tell = (fixed: boolean) => {
    if (!truth || !rv) return;
    const ids = truth.map((a) => a.id), r = new Set(rv);
    o.seen({ ids, stale: ids.length !== r.size || ids.some((id) => !r.has(id)), fixed });
  };
  /** Until the answer is here nothing is known, so nothing is corrected. */
  const reread = (): Promise<void> => { turn++; last = null; truth = null; return look(); };
  const old = () => now() - truthAt > OLD;
  /** The same without forgetting: if Roblox does not answer, what we knew still beats what its editor believes. */
  const look = (): Promise<void> => {
    const at = turn;
    return reading ??= o.reread().catch(() => null).then((l) => {
      reading = null;
      if (l && at === turn) { learn(l); tell(false); }
      else if (l && !truth) return look(); // asked before the newest save or change: without an item just put on, the next press would take it off
    });
  };

  function plan(n: number, body: string): string | null {
    turn++; save = n;
    // the same save again right after a 403 is Roblox's retry with a new token: exactly what was planned the first time
    if (last && last.body === body && now() - last.at < RETRY) { const l = last; last = null; sent.set(n, l); return l.fixed ? l.out : null; }
    last = null;
    const data = parse(body), def = isObj(data) ? data["avatarDefinition"] : null, model = isObj(def) ? def["updateAvatarModel"] : null;
    const v4 = isObj(model) ? list(model["assets"]) : null, v2 = !v4 && isObj(data) ? list(data["assets"]) : null;
    const v1 = !v4 && !v2 && isObj(data) && Array.isArray(data["assetIds"]) ? data["assetIds"].filter((x): x is number => Number.isSafeInteger(x)).map((id): Item => ({ id })) : null;
    const req = v4 ?? v2 ?? v1;
    if (!isObj(data) || !req || !truth) return null;
    learnTypes(req);
    if (rv) { // ids only: an added item of unknown kind is the kind Roblox swapped out for it
      const was = new Set(rv), will = new Set(req.map((a) => a.id)), add = req.filter((a) => !was.has(a.id)), drop = [...new Set(rv.filter((id) => !will.has(id)).map((id) => types.get(id)))];
      if (add.length === 1 && add[0] && !types.has(add[0].id) && drop.length === 1 && drop[0] !== undefined) types.set(add[0].id, drop[0]);
    }
    const pressed = click && now() - click[1] <= CLICK ? click[0] : 0;
    click = null;
    const m = merge(truth, rv ?? truth.map((a) => a.id), req, (id) => types.get(id), caps(rules as Parameters<typeof caps>[0]), pressed);
    // taken as worn at once, so a quick second press is planned on top of this one
    truth = planned = m ?? req; truthAt = now(); rv = req.map((a) => a.id);
    const out = !m ? body : JSON.stringify(v4 ? { ...data, avatarDefinition: { ...(def as object), updateAvatarModel: { ...(model as object), assets: m } } } : v2 ? { ...data, assets: m } : { ...data, assetIds: m.map((a) => a.id) });
    sent.set(n, { body, out, fixed: !!m });
    if (sent.size > 50) sent.delete(sent.keys().next().value!);
    return m ? out : null;
  }

  return {
    /** A real press on an item card. The next save within 4 s belongs to it. */
    clicked(id: number) { click = [id, now()]; },
    /** The pointer is over the items: have the answer ready. */
    warm() { if (!truth || old()) void look(); },
    /** Someone else may have changed the avatar. */
    reread,
    /** ROXTRA changed it: this is worn now, and the editor does not know. */
    own(l: Item[]) { turn++; learn(l); tell(false); },
    /** Corrected body, or null: send Roblox's own. At once when we know what is worn. */
    ask(n: number, body: string): string | null | Promise<string | null> {
      if (truth && !old()) return plan(n, body);
      late.add(n);
      return look().then(() => late.delete(n) ? plan(n, body) : null); // answered by now: it went out without us, and planning it on top of itself would take the item off
    },
    heard(m: Heard): void {
      if (m.k === 1) {
        if (/(wear|remove)$/.test(m.u.replace(/\?.*/, ""))) { if (good(m.s)) { rv = null; void reread(); } return; }
        const j = good(m.s) ? parse(m.t) : null;
        if (!isObj(j)) return;
        if (/^v1\/avatar-rules/.test(m.u)) rules = j;
        else if (/^v1\/avatar-inventory/.test(m.u)) {
          for (const it of Array.isArray(j["avatarInventoryItems"]) ? j["avatarInventoryItems"] : []) {
            const c: unknown = isObj(it) ? it["itemCategory"] : null; // itemType 1: an asset, itemSubType: which kind
            if (isObj(it) && isObj(c) && c["itemType"] === 1 && Number.isSafeInteger(it["itemId"]) && typeof c["itemSubType"] === "number") types.set(it["itemId"] as number, c["itemSubType"]);
          }
        } else { const l = wornIn(j); if (l && m.n > save) { learn(l); tell(false); } }
        return;
      }
      const p = sent.get(m.n), j = parse(m.t);
      sent.delete(m.n); late.delete(m.n);
      if (m.s === 403 && p && p.fixed === m.x) { last = { ...p, at: now() }; return; } // the token was old: the editor sends it again
      if (p && p.fixed === m.x && good(m.s) && !(isObj(j) && j["success"] === false) && truth === planned) tell(p.fixed);
      else void reread(); // refused, lost, our list came too late, or a list was read while it was on its way
    },
  };
}
export type Stacker = ReturnType<typeof makeStacker>;
