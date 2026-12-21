// From our pages and scripts to the worker part (worker/ops.ts). The one place that knows how messages travel.
import type { Question } from "./worker/swap";
import type { State } from "./worker/ops";
import type { Who } from "./vault/format";

export type { State, Who, Question };
export type { PublicAccount } from "./vault/format";
/** What the worker refused, in words for the user. `code`: docs/rewrite/areas/accounts.md, 2.4. */
export type Refusal = Error & { code?: string; current?: Who | null };
export type Ask = <T = object>(op: string, input?: object) => Promise<T>;

const tell = (m: object): Promise<unknown> => chrome.runtime.sendMessage(m);
export const ask: Ask = async <T,>(op: string, input: object = {}) => {
  const r = await tell({ ...input, type: "rx-acct", op }) as { ok?: boolean; code?: string; error?: string; current?: Who | null } | undefined;
  if (!r?.ok) throw Object.assign(new Error(r?.error ?? "ROXTRA did not answer. Reload the page and try again."), { code: r?.code, current: r?.current });
  return r as T;
};
/** Our script on www.roblox.com: the window opened with this secret, or closed. The frame inside says what is wrong, so this never fails. */
export const tellWindow = (open: boolean, token?: string): Promise<unknown> => tell({ type: "rx-acct-window", open, token }).catch(() => undefined);
export const openAccounts = (): Promise<unknown> => tell({ type: "rx-acct-open" });
