// What Roblox has saved, and the one request that changes it. All of it goes through the area's writer: it checks the account, runs build() with fresh
// data while no other change is running, compares the request with the table, sends it once.
import { send, wornNow } from "../../api/avatar.shared";
import { UnreadableError } from "../../look/read";
import { isObj, posInt, type WAsset } from "../../look/types";
import { read, sleep, type Life } from "../../net";
import { saveStep } from "../steps";
import { BACKGROUND_TYPE, changedParts, issues, rebase, same, type Doc } from "./state";

export const V4_URL = "https://avatar.roblox.com/v4/avatar?selectionTypes=0&selectionTypes=1&selectionTypes=2&selectionTypes=3&selectionTypes=4&selectionTypes=5&selectionTypes=6";
/** null: no background. undefined: the answer does not say. */
export function readBackground(raw: unknown): WAsset | null | undefined {
  const c = isObj(raw) ? raw.avatarConfigurations ?? raw.outfitConfigurations : null;
  if (!isObj(c)) return undefined;
  if (c.background === undefined || c.background === null) return null;
  const a = isObj(c.background) ? c.background.backgroundAsset : undefined;
  if (a === null) return null;
  if (!isObj(a)) return undefined;
  if (a.id === 0) return null;
  const id = posInt(a.id);
  return id ? { id, name: typeof a.name === "string" && a.name ? a.name.slice(0, 200) : `#${id}`, assetType: { id: BACKGROUND_TYPE, name: "AvatarBackground" } } : undefined;
}
export const v4Now = (life: Life): Promise<unknown> => read(life, V4_URL, { parse: (x) => x, fresh: true, private: true, retry: false });
/** Strict on the look (it throws), modest on the background: that one is just left alone when unknown. */
export async function docNow(life: Life): Promise<Doc> {
  const [look, bg] = await Promise.all([wornNow(life), v4Now(life).then(readBackground, () => undefined)]);
  return { look, bg };
}
export type SaveResult =
  | { state: "done"; doc: Doc; /** Roblox has something else than we sent. */ differs: string[] }
  | { state: "nothing"; doc: Doc }
  /** Someone changed the same things. Nothing was sent. Ask, then save again with `now` as the base. */
  | { state: "clash"; what: string[]; now: Doc }
  | { state: "refused"; why: string; now: Doc | null }
  | { state: "unknown"; why: string; now: Doc | null };
export const PART_NAME = { UpdateAssets: "the items", UpdateBodyColors: "the colours", UpdateAvatarType: "R6 or R15", UpdateScales: "the body size", UpdateBackground: "the background" } as const;

/** `base`: what the editor thought Roblox has. `mine`: what the user made of it. */
export async function save(life: Life, me: number, base: Doc, mine: Doc): Promise<SaveResult> {
  let clash: { what: string[]; now: Doc } | null = null, sent: Doc | null = null, had: Doc | null = null, nothing = false;
  const names = new Map([...mine.look.assets, ...base.look.assets].map((a) => [a.id, a.name]));
  const r = await send(life, me, async () => {
    const now = await docNow(life);
    had = now;
    // our own worn list and Roblox's: the empty answer of a sick server must never become "take everything off"
    if (!now.look.assets.length && base.look.assets.length) throw new UnreadableError("Roblox says you wear nothing. That is not what the editor loaded, so nothing was changed. Try again, or reload the page.");
    const { doc, clash: what } = rebase(base, mine, now);
    if (what.length) { clash = { what, now }; return { error: "clash" }; }
    const parts = changedParts(now, doc);
    if (!parts.length) { nothing = true; return { error: "nothing" }; }
    const wrong = issues(doc.look)[0]; // both sides together can be over a limit
    if (wrong) return { error: `Together with a change made somewhere else: ${wrong.text}` };
    sent = doc;
    return saveStep(doc.look, doc.bg?.id ?? 0, parts);
  }, (id) => names.get(id) ?? `#${id}`).catch((e: unknown) => ({ state: "refused" as const, why: e instanceof Error ? e.message : "Nothing was sent. Try again." }));
  if (clash) return { state: "clash", ...(clash as { what: string[]; now: Doc }) };
  if (nothing && had) return { state: "nothing", doc: had };
  let now: Doc | null = sent ? await docNow(life).catch(() => null) : had;
  if (r.state === "done") {
    const want = sent!;
    if (now && !same(now, want)) { await sleep(life, 1500).catch(() => {}); now = await docNow(life).catch(() => now); } // Roblox can be a moment behind itself
    return { state: "done", doc: now ?? want, differs: now ? changedParts(now, want).map((p) => PART_NAME[p]) : [] };
  }
  if (now && sent && same(now, sent)) return { state: "done", doc: now, differs: [] }; // no answer, or one we can't read, but Roblox has what we asked for
  return { state: r.state, why: r.why.replace("not owned or not an emote", "not owned, off sale or not wearable").replace("the emote change", "the avatar"), now };
}
