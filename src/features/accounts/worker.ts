// Saved accounts in the worker. This file is there at every start of the worker, so it is small: which login the browser has, whether one is being
// checked, and the repair of a check that was cut off. The operations are in worker/ops.ts, loaded when somebody asks for one.
import { answer, login, onForget, type WorkerModule } from "../../core/worker";
import { acct, acctOpen, acctWindow, presence } from "./messages";
import { type AccountsForMcp, provideAccounts } from "./public";
import { alone, isSwapping, K_MARKER, loginMark, state, swapTurn, together } from "./worker/login";

const ops = async () => { const m = await import("./worker/ops"); m.useState(state()); return m; };
const mcp = async () => (await ops()).mcp;
let looked: Promise<unknown> = Promise.resolve();
/** Which login this is. A page's question wakes the worker, so the first look (repair) may still be running: wait for it, or the answer is "unknown". */
const mark = async (): Promise<string | null> => { await looked; return loginMark(); };
const forMcp: AccountsForMcp = {
  alone, together, loginMark: mark,
  savedUserIds: async () => (await mcp()).savedUserIds(), resolve: async (o) => (await mcp()).resolve(o), list: async (o) => (await mcp()).list(o), unlock: async (p) => (await mcp()).unlock(p),
  switchTo: async (o) => (await mcp()).switchTo(o), saveCurrent: async () => (await mcp()).saveCurrent(), saveCurrentQueued: async () => (await mcp()).saveCurrentQueued(),
  exportAll: async (o) => (await mcp()).exportAll(o), recovery: async (a) => (await mcp()).recovery(a),
};
const status = () => import("./worker/presence"), show = async () => (await status()).block(false);
/** Nearly always there is nothing to repair: one read. Else, or when it can't be read, nobody hears who is signed in until it is sorted out. */
async function repair(): Promise<void> {
  const first = alone(async () => {
    if (!isSwapping()) return false;
    if ((await chrome.storage.local.get(K_MARKER))[K_MARKER] !== undefined) return true;
    state().swapping = false; // nothing was swapped, so what somebody read meanwhile still holds: no new turn
    return false;
  });
  looked = first.catch(() => {});
  if (await first) await (await ops()).start();
}

export const worker: WorkerModule = {
  top() {
    login.mark = mark; login.revision = swapTurn;
    provideAccounts(forMcp);
    onForget(() => { void show().catch(() => {}); }); // somebody else signed in: appear offline was not their wish
    void repair().catch((e) => console.warn("ROXTRA accounts:", e instanceof Error ? e.name : "start"));
  },
  on: [
    answer(acct, async (m, sender) => (await ops()).handle(m, sender)),
    answer(acctWindow, async (m, sender) => (await ops()).handleWindow(m, sender)),
    answer(acctOpen, async () => (await ops()).openPage()),
    answer(presence, async ({ said }) => (await status()).decide(said)),
  ],
  // A browser start: the rule is back before the first page, for the login that asked for it. An install or update starts without it.
  started: async (why) => { if (why === null) await (await status()).decide(null); else await show(); },
  settings: async (s) => (await status()).presenceSettings(s.get),
  busy: () => state().running > 0,
};
