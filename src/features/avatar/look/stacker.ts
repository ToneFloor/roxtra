// Keeps apart what is really worn, what Roblox's editor believes and what is on its way, and answers each save of the editor with the list to send instead.
import { caps, merge, typeIn, type Item } from "./merge";
import { isObj } from "./types";

/** `k` 1: an answer to something the editor read or wore another way, 2: the answer to a save. `n` rises over both. `u`: the path. `s`: 0 when lost. `x`: our list was sent. */
export type Heard = { k: 1 | 2; n: number; u: string; s: number; t: string; x: boolean };
/** A save that waits for our answer, `b` is its body. */
export type Asked = { n: number; b: string };
/** `stale`: the editor's check marks are wrong. `fixed`: a save that we corrected was just accepted. */
export type Seen = { ids: number[]; stale: boolean; fixed: boolean };

const LONGEST = 3_000_000; // letters in one message; an inventory page has far less
const PRESS_MS = 4000; // the editor saves well within this
const FRESH_MS = 20_000; // a row of presses needs no read in between, a change in the app is noticed soon
const RETRY_MS = 4000; // after a 403 the editor sends again at once
const WARM_MS = 5000; // the pointer moves all the time: a read that failed is not repeated for each card
const MOST = 40; // saves without an answer

const parse = (text: string): unknown => { try { return JSON.parse(text); } catch { return null; } };
const good = (s: number) => s >= 200 && s < 300;
const refused = (answer: unknown) => isObj(answer) && answer.success === false;
const idsOf = (list: Item[]) => list.map((a) => a.id);
/** One bad entry spoils the list: the next save we correct would leave that item out. */
const itemsIn = (list: unknown): Item[] | null => Array.isArray(list) && list.every((a) => isObj(a) && Number.isSafeInteger(a.id)) ? list as Item[] : null;

/** What the page's world says. Any script of the page could say it, so everything is checked. */
export function readMessage(detail: unknown): Heard | Asked | null {
  const m = typeof detail === "string" && detail.length <= LONGEST ? parse(detail) : null;
  if (!isObj(m)) return null;
  const { k, n, u, s, t, x, b } = m;
  if (!Number.isSafeInteger(n) || typeof u !== "string") return null;
  if (typeof b === "string") return { n: n as number, b };
  return (k === 1 || k === 2) && Number.isSafeInteger(s) && typeof t === "string" && typeof x === "boolean" ? { k, n: n as number, u, s: s as number, t, x } : null;
}

type Save = { items: Item[]; body(list: Item[]): string };
/** The worn list in any of the editor's three forms, and the way back into the same form. */
function readSave(text: string): Save | null {
  const o = parse(text);
  if (!isObj(o)) return null;
  const model = isObj(o.avatarDefinition) ? o.avatarDefinition.updateAvatarModel : null;
  const at = isObj(model) && Array.isArray(model.assets) ? model : Array.isArray(o.assets) ? o : null;
  const items = itemsIn(at ? at.assets : Array.isArray(o.assetIds) ? o.assetIds.map((id: unknown) => ({ id })) : null);
  return items && { items, body: (list) => { if (at) at.assets = list; else o.assetIds = idsOf(list); return JSON.stringify(o); } };
}

export type Stacker = {
  clicked(id: number): void; warm(): void; reread(): Promise<void>; own(list: Item[]): void;
  ask(n: number, body: string): string | null | Promise<string | null>; heard(m: Heard): void;
};
export function makeStacker(o: { reread(): Promise<Item[] | null>; seen(s: Seen): void; now?(): number }): Stacker {
  const now = () => o.now ? o.now() : Date.now(), types = new Map<number, number>();
  let worn: Item[] | null = null, at = -Infinity; // -Infinity: known, but not to be trusted without a read
  let planned = false; // `worn` is the list of the newest save, no other list came in since
  let belief: number[] | null = null, cap = caps(null), press: { ids: number[]; at: number } | null = null; // every card pressed since the last save, the last one at the end
  let had: number[] = []; // what the editor read as worn since its last save: it can still have that when ROXTRA took it off
  let newest = -1, change = 0, tried = -Infinity, reading: Promise<void> | null = null; // `change` rises when a read of ours that is under way gets old
  type Sent = { b: string; answer: string | null; waits: boolean; retry: boolean };
  const sent = new Map<number, Sent>();
  let retries: { b: string; answer: string | null; at: number }[] = [];

  const know = (id: number, type: number | undefined) => { if (type !== undefined) types.set(id, type); };
  const learn = (list: Item[]) => list.forEach((entry) => know(entry.id, typeIn(entry)));
  const pressedNow = () => press && now() - press.at < PRESS_MS ? press.ids : [];
  const fresh = () => worn !== null && now() - at < FRESH_MS;
  const tell = (fixed: boolean) => { const ids = idsOf(worn ?? []), b = belief && new Set(belief); o.seen({ ids, stale: !b || b.size !== new Set(ids).size || ids.some((id) => !b.has(id)), fixed }); };
  function take(list: Item[]): void { learn(list); worn = list; at = now(); planned = false; }
  function accept(list: Item[]): void { take(list); belief ??= idsOf(list); tell(false); }

  async function load(): Promise<void> {
    for (;;) {
      const from = change;
      tried = now();
      const list = itemsIn(await (async () => o.reread())().catch(() => null));
      if (from !== change && !fresh()) continue; // something happened meanwhile, and nothing newer is known
      reading = null; // before the callback: who asks from now on needs a new read
      if (from === change && list) accept(list);
      return;
    }
  }
  const read = (): Promise<void> => reading ??= load();
  /** The list we have may be wrong. It is kept for the case that the read fails: it still beats what the editor believes. */
  function doubt(): void { change++; at = -Infinity; planned = false; void read(); }
  function forget(): Promise<void> { change++; worn = null; planned = false; return read(); }

  function plan(s: Sent, save: Save, before: number[] | null, presses: number[], read: number[]): string | null {
    const base = worn!, was = before ?? idsOf(base), added = save.items.filter((a) => !was.includes(a.id)), gone = new Set(was.filter((id) => !presses.includes(id) && !save.items.some((a) => a.id === id)).map((id) => types.get(id))), [t] = gone;
    if (added.length === 1 && !types.has(added[0]!.id) && gone.size === 1 && t !== undefined) types.set(added[0]!.id, t); // the editor swaps like for like
    const list = merge(base, was, save.items, (id) => types.get(id), cap, presses.at(-1), presses.slice(0, -1), read), old = new Map(base.map((a) => [a.id, a]));
    worn = (list ?? save.items).map((a) => ({ ...old.get(a.id), ...a })); // the editor often sends bare ids: keep the layers and adjustments we know
    at = now(); planned = true; change++;
    s.waits = false;
    return s.answer = list && save.body(list);
  }

  return {
    clicked(id) { press = { ids: [...pressedNow(), id], at: now() }; },
    warm() { if (!fresh() && now() - tried >= WARM_MS) void read(); },
    reread: forget,
    own(list) { change++; take(list); tell(false); },
    ask(n, body) {
      const presses = pressedNow(), before = belief, held = had, save = readSave(body);
      const i = retries.findIndex((r) => r.b === body && now() - r.at < RETRY_MS);
      if (i < 0) press = null; // every save uses it up, whatever becomes of it. A repeat did so the first time: what waits now is for a later save
      newest = Math.max(newest, n);
      const s: Sent = { b: body, answer: null, waits: false, retry: false };
      sent.set(n, s);
      if (sent.size > MOST) sent.delete(sent.keys().next().value!);
      if (save) { learn(save.items); belief = idsOf(save.items); had = []; }
      if (i >= 0) { change++; s.retry = true; return s.answer = retries.splice(i, 1)[0]!.answer; }
      if (!save) { change++; planned = false; return null; }
      if (fresh()) return plan(s, save, before, presses, held);
      s.waits = true;
      return read().then(() => {
        if (sent.get(n) !== s) return null; // its answer is here already: Roblox's own save went out
        if (worn) return plan(s, save, before, presses, held);
        s.waits = false;
        return null;
      });
    },
    heard({ k, n, u, s: status, t, x }) {
      const answer = parse(t), ok = good(status) && !refused(answer), path = u.replace(/\?.*/s, "");
      if (k === 1) {
        if (/\/(wear|remove)$/.test(path)) { if (ok) { newest = Math.max(newest, n); belief = null; void forget(); } return; }
        if (!good(status) || !isObj(answer)) return;
        if (path.endsWith("/avatar-rules")) cap = caps(answer);
        else if (path.endsWith("/avatar-inventory")) {
          for (const row of Array.isArray(answer.avatarInventoryItems) ? answer.avatarInventoryItems : []) {
            const id = isObj(row) ? row.itemId : null, c = isObj(row) ? row.itemCategory : null;
            if (typeof id === "number" && isObj(c) && c.itemType === 1 && typeof c.itemSubType === "number") types.set(id, c.itemSubType);
          }
        } else {
          const list = itemsIn(isObj(answer.avatarModel) ? answer.avatarModel.assets : answer.assets);
          if (list) had = idsOf(list);
          if (list && n > newest) accept(list); // asked before the newest save: an item just put on is missing in it
        }
        return;
      }
      const s = sent.get(n);
      sent.delete(n);
      newest = Math.max(newest, n);
      if (s?.waits) planned = false;
      const expected = s !== undefined && x === (s.answer !== null);
      if (status === 403 && expected && !s.retry) { retries = [...retries.filter((r) => now() - r.at < RETRY_MS), { b: s.b, answer: s.answer, at: now() }]; return; }
      if (ok && expected && planned && !s.waits) { at = now(); tell(s.answer !== null); } else doubt();
    },
  };
}
