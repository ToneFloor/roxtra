// The one copy of what all groups share. Only the bridge may import this.
import { paymentRecord } from "../areas";
import { takeFile } from "./files";
import type { Host } from "./host";

export async function makeHost(accounts: Host["accounts"]): Promise<Host> {
  const pay = await paymentRecord(), { ledger, getJob, findJob, saveJob } = pay;
  return { accounts, pay, ledger, getJob, findJob, saveJob, takeFile };
}
