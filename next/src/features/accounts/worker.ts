// Saved accounts in the worker. This file is there at every start of the worker, so it is small: which login the browser has, whether one is being
// checked, and the repair of a check that was cut off. The operations are in worker/ops.ts, loaded when somebody asks for one.
import { answer, login, type WorkerModule } from "../../core/worker";
import { acct, acctOpen, acctWindow } from "./messages";
import { type AccountsForMcp, provideAccounts } from "./public";
import { alone, endSwap, isSwapping, K_MARKER, loginMark, state, swapTurn, together } from "./worker/login";

const ops = async () => { const m = await import("./worker/ops"); m.useState(state()); return m; };
const mcp = async () => (await ops()).mcp;
const forMcp: AccountsForMcp = {
  alone, together, loginMark,
  savedUserIds: async () => (await mcp()).savedUserIds(), resolve: async (o) => (await mcp()).resolve(o), list: async (o) => (await mcp()).list(o), unlock: async (p) => (await mcp()).unlock(p),
  switchTo: async (o) => (await mcp()).switchTo(o), saveCurrent: async () => (await mcp()).saveCurrent(), saveCurrentQueued: async () => (await mcp()).saveCurrentQueued(),
  exportAll: async (o) => (await mcp()).exportAll(o), recovery: async (a) => (await mcp()).recovery(a),
};
/** Nearly always there is nothing to repair: one read. Else, or when it can't be read, nobody hears who is signed in until it is sorted out. */
async function repair(): Promise<void> {
  const cut = await alone(async () => {
    if (!isSwapping()) return false;
    if ((await chrome.storage.local.get(K_MARKER))[K_MARKER] !== undefined) return true;
    endSwap();
    return false;
  });
  if (cut) await (await ops()).start();
}

export const worker: WorkerModule = {
  top() {
    login.mark = loginMark; login.revision = swapTurn;
    provideAccounts(forMcp);
    void repair().catch((e) => console.warn("ROXTRA accounts:", e instanceof Error ? e.name : "start"));
  },
  on: [
    answer(acct, async (m, sender) => (await ops()).handle(m, sender)),
    answer(acctWindow, async (m, sender) => (await ops()).handleWindow(m, sender)),
    answer(acctOpen, async () => (await ops()).openPage()),
  ],
  busy: () => state().running > 0,
};
