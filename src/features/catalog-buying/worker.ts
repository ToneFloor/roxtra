// This area's part of the background worker: the record of payments. The code loads with the first message.
import { answer, type WorkerModule } from "../../core/worker";
import { lease, open, paid, reserve, settle } from "./buy/messages";

const record = async () => (await import("./buy/ledger")).ledger;
export const worker: WorkerModule = {
  on: [
    answer(reserve, async ({ spend, id, again }) => (await record()).reserve(spend, { id, ...(again ? { again } : {}) })),
    answer(settle, async ({ uid, id, end, attempt }) => (await record()).settle(uid, id, end, attempt)),
    answer(open, async (s) => (await record()).open(s)),
    answer(paid, async (s) => (await record()).paid(s)),
    answer(lease, async ({ uid, id, on }) => (await record()).lease(uid, id, on)),
  ],
};
