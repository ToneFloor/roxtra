// Our part of the background worker: the Rolimons table, loaded only when a page asks for it.
import { answer, type WorkerModule } from "../../core/worker";
import { askItems, askPlayer } from "./messages";

export const worker: WorkerModule = {
  on: [
    answer(askItems, async ({ ids, wait }) => (await import("./rolimons/serve")).rolimonsRows(ids, { wait })),
    answer(askPlayer, async ({ userId }) => (await import("./rolimons/serve")).rolimonsPlayer(userId)),
  ],
};
