// One change to an avatar at a time, over every Roblox tab and the full editor's frame. The line is in the worker (turns.ts): roblox.com and our own
// pages don't share locks, and Roblox's scripts could sit on one of theirs. Everything a change is based on must be read inside `run`.
import { send } from "../../../core/messages";
import { holdTurn, takeTurn } from "../messages";

const BUSY = "Another change to your avatar is still running. Try again in a moment.";
/** Rejects, and runs nothing, when somebody else is not done after ten seconds or the worker can't be asked. */
export async function turn<T>(uid: number, run: () => Promise<T>): Promise<T> {
  const id = crypto.randomUUID(), hold = (on: boolean) => { void send(holdTurn, { id, on }).catch(() => {}); }, gone = () => hold(false);
  globalThis.addEventListener?.("pagehide", gone);
  let beat: ReturnType<typeof setInterval> | undefined;
  try {
    if (!await send(takeTurn, { uid, id })) throw new Error(BUSY);
    beat = setInterval(() => hold(true), 20_000); // the worker would fall asleep after 30 s, and forget whose turn it is
    return await run();
  } finally { clearInterval(beat); globalThis.removeEventListener?.("pagehide", gone); gone(); }
}
