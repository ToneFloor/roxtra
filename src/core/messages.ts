// Messages between page scripts, extension pages and the worker. Both sides import the same definition, so a name, its data and its answer
// can't drift apart. The worker checks who sent it before anything else (worker/shell.ts).
type Sender = chrome.runtime.MessageSender;
export type From = "roblox" | "extension" | "frame" | "any" | "worker" | ((sender: Sender) => boolean);
export type Message<I, O> = {
  readonly name: string;
  /** "roblox": our script in the top frame of www.roblox.com. "extension": our own page in its own tab or the popup. "any": those two.
   *  "frame": our own page shown inside another page. "worker": the worker, to a page script (toPage, ctx.receive). Or decide yourself. */
  readonly from: From;
  /** Turns whatever arrived into the data, or null to refuse it. */
  readonly input: (v: unknown) => I | null;
  /** At most this many at once per sender, and one more after each `everyMs`. */
  readonly limit?: readonly [burst: number, everyMs: number];
  readonly answer?: O; // type only
};
export const message = <I = void, O = void>(name: string, o: Omit<Message<I, O>, "name" | "answer">): Message<I, O> => ({ name, ...o });

/** For messages without data. */
export const nothing = (): void => undefined;

const ours = (url = ""): boolean => url.startsWith(chrome.runtime.getURL(""));
/** Is this sender the one the message is meant for? Every message goes through here first, on both sides. */
export function mayAsk(from: From, s: Sender): boolean {
  if (s.id !== chrome.runtime.id) return false;
  const top = !s.tab || s.frameId === 0;
  if (typeof from === "function") return from(s);
  if (from === "worker") return false; // the page side checks that itself (runtime.ts)
  if (from === "frame") return !top && ours(s.url);
  const roblox = !!s.tab && top && !!s.url?.startsWith("https://www.roblox.com/"), own = top && ours(s.url);
  return from === "roblox" ? roblox : from === "extension" ? own : roblox || own;
}

/** The text for a failure, for the other side to show. */
export const reason = (e: unknown): string => e instanceof Error && e.message ? e.message : "It did not work";
type Reply = { ok: true; value: unknown } | { ok: false; error: string };
export const isReply = (v: unknown): v is Reply => !!v && typeof v === "object" && typeof (v as Reply).ok === "boolean";

/** Ask the worker. Rejects with its reason, or when nobody answers (the extension was updated: the page needs a reload). */
export async function send<I, O>(m: Message<I, O>, ...data: [I] extends [void] ? [] : [I]): Promise<O> {
  return open(await chrome.runtime.sendMessage({ type: m.name, data: data[0] }).catch(() => null));
}
/** The answer inside a reply. */
export function open<O>(r: unknown): O {
  if (!isReply(r)) throw new Error("ROXTRA was updated or is restarting. Reload the page and try again.");
  if (!r.ok) throw new Error(r.error);
  return r.value as O;
}
