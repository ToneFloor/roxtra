// The background part, loaded when settings were saved or the browser started: the rule for plain avatar pictures, and the masks for the next page.
import type { WorkerModule } from "../../core/worker";

export const worker: WorkerModule = { settings: (s) => Promise.all([import("./pictures").then((m) => m.follow(s)), import("./streamer/keep").then((m) => m.keepMasks(s))]) };
