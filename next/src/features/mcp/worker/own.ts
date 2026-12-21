// The one copy of what all groups share. Only the bridge may import this.
import { findJob, getJob, ledger, saveJob } from "../areas";
import { takeFile } from "./files";
import type { Host } from "./host";

export const makeHost = (accounts: Host["accounts"]): Host => ({ accounts, ledger, getJob, findJob, saveJob, takeFile });
