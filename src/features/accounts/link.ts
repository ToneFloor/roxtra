// From our pages and scripts to the worker part (worker/ops.ts).
import { send } from "../../core/messages";
import { acct, acctOpen, acctWindow } from "./messages";
import type { Question } from "./worker/swap";
import type { State } from "./worker/ops";
import type { Who } from "./vault/format";

export type { State, Who, Question };
export type { PublicAccount } from "./vault/format";
/** What the worker refused, in words for the user. `code`: docs/rewrite/areas/accounts.md, 2.4. */
export type Refusal = Error & { code?: string; current?: Who | null };
export type Ask = <T = object>(op: string, input?: object) => Promise<T>;

export const ask: Ask = async <T,>(op: string, input: object = {}) => {
  const r = await send(acct, { ...input, op });
  if (!r.ok) throw Object.assign(new Error(r.error), { code: r.code, current: r.current });
  return r as T;
};
/** Unlocks with the passphrase sent last: one corrected and sent while the one before was still being checked comes next. */
export async function unlock(via: Ask, newest: () => string): Promise<void> {
  for (;;) {
    const pass = newest();
    try { await via("unlock", { pass }); return; } catch (e) { if ((e as Refusal).code !== "wrong" || newest() === pass) throw e; }
  }
}
/** Our script on www.roblox.com: the window opened with this secret, or closed. The frame inside says what is wrong, so this never fails. */
export const tellWindow = (open: boolean, token?: string): Promise<unknown> => send(acctWindow, { open, token }).catch(() => undefined);
/** Before a switch that can lose the login in the browser: the kit's confirm, on the page and in the window. */
export const LEAVE = { title: "Switch without saving?", body: "The account that is logged in now is not saved here. You may need its password to get back to it.", confirm: "Switch without saving", danger: true } as const;
export const openAccounts = (): Promise<unknown> => send(acctOpen);
