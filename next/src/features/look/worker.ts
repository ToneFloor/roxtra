// The background part: only the rule for plain avatar pictures, loaded when settings were saved or the browser started.
import type { WorkerModule } from "../../core/worker";

export const worker: WorkerModule = { settings: async (s) => (await import("./pictures")).follow(s) };
