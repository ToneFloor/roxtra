// Save: the one request that changes what Roblox has. It goes through the area's writer: it checks the account, runs build() with fresh
// data while no other change is running, compares the request with the table, sends it once.
import { send } from "../../api/avatar.shared";
import { UnreadableError } from "../../look/read";
import { sleep, type Life } from "../../net";
import { saveStep } from "../steps";
import { docNow } from "./now";
import { changedParts, issues, rebase, same, type Doc } from "./state";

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
