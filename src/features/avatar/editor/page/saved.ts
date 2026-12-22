// Save: the one request that changes what Roblox has. It goes through the area's writer: it checks the account, runs build() with fresh
// data while no other change is running, compares the request with the table, sends it once.
import { send } from "../../api/avatar.shared";
import { sleep, type Life } from "../../net";
import { saveStep, type Part } from "../steps";
import { docNow } from "./now";
import { changedParts, issues, landed, mineFirst, rebase, same, type Doc } from "./state";

export type SaveResult =
  | { state: "done"; doc: Doc; /** Roblox has something else than we sent. */ differs: string[] }
  | { state: "nothing"; doc: Doc }
  /** Someone changed the same things. Nothing was sent. Ask, then save `want` with `now` as the base. */
  | { state: "clash"; what: string[]; now: Doc; want: Doc }
  /** `now`: the last thing Roblox said this account has on. null: it said nothing we can use. */
  | { state: "refused" | "unknown"; why: string; now: Doc | null };
export const PART_NAME = { UpdateAssets: "the items", UpdateBodyColors: "the colours", UpdateAvatarType: "R6 or R15", UpdateScales: "the body size", UpdateBackground: "the background" } as const;
const NO_BACKGROUND = "Roblox did not say which background you have now, so nothing was sent. Try again, or undo your change of the background.";

/** `base`: what Roblox had when `mine` was made of it. `tried`: an earlier Save that got no answer. */
export async function save(life: Life, me: number, base: Doc, mine: Doc, tried: Doc | null = null): Promise<SaveResult> {
  let clash: { what: string[]; now: Doc; want: Doc } | null = null, sent: Doc | null = null, parts: Part[] = [], had: Doc | null = null, nothing = false;
  const names = new Map([...mine.look.assets, ...base.look.assets].map((a) => [a.id, a.name])), believe = (d: Doc) => mine.look.assets.length ? d : undefined; // the user took everything off: then an empty answer is fine
  const r = await send(life, me, async () => {
    const now = had = await docNow(life, me, believe(base)), from = tried ? landed(base, tried, now) : base, { doc, clash: what } = rebase(from, mine, now);
    if (what.length) { clash = { what, now, want: mineFirst(mine, doc) }; return { error: "clash" }; }
    if (now.bg === undefined && changedParts(from, mine).includes("UpdateBackground")) return { error: NO_BACKGROUND };
    parts = changedParts(now, doc);
    if (!parts.length) { nothing = true; return { error: "nothing" }; }
    const wrong = issues(doc.look)[0]; // both sides together can be over a limit
    if (wrong) return { error: `Together with a change made somewhere else: ${wrong.text}` };
    sent = doc;
    return saveStep(doc.look, doc.bg?.id ?? 0, parts);
  }, (id) => names.get(id) ?? `#${id}`).catch((e: unknown) => ({ state: "refused" as const, why: e instanceof Error ? e.message : "Nothing was sent. Try again." }));
  if (clash) return { state: "clash", ...(clash as { what: string[]; now: Doc; want: Doc }) };
  if (nothing && had) return { state: "nothing", doc: had };
  const want = sent as Doc | null, again = () => docNow(life, me, believe(want!)).catch(() => null);
  let now = want ? await again() : null;
  if (want && r.state === "done") {
    /** Roblox took it, so a background it does not name now is the one we sent. */
    const seen = (d: Doc): Doc => d.bg === undefined ? { ...d, bg: want.bg } : d;
    if (now && !same(seen(now), want)) { await sleep(life, 1500).catch(() => {}); now = await again() ?? now; } // Roblox can be a moment behind itself
    return { state: "done", doc: now ? seen(now) : want, differs: now ? changedParts(seen(now), want).map((p) => PART_NAME[p]) : [] };
  }
  // no answer, or one we can't read, but Roblox has all we asked for. What it does not say counts only when we did not ask for it
  if (now && want && same(now.bg === undefined && !parts.includes("UpdateBackground") ? { ...now, bg: want.bg } : now, want)) return { state: "done", doc: now, differs: [] };
  return { state: r.state === "unknown" ? "unknown" : "refused", why: "why" in r ? r.why.replace("not owned or not an emote", "not owned, off sale or not wearable").replace("the emote change", "the avatar") : "Nothing was sent. Try again.", now: now ?? had };
}
