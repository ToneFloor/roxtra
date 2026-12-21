// Always in the worker: it runs when a check is switched off, so nothing else needs to load for it.
import type { SettingId } from "../../../core";
import { K } from "./model";
import type { Get } from "./show";

/** A check that is off forgets what it knew, for every account: switched on again it starts with a silent look, not with old news. */
export async function forget(get: Get): Promise<void> {
  const off = (id: SettingId) => get(id) !== true, bases: string[] = [
    ...(off("notify.friends") ? [K.pres] : []), ...(off("notify.trades") ? [K.trades] : []), ...(off("notify.messages") ? [K.msg] : []),
    ...(off("notify.items") ? [K.snaps] : []), ...(off("notify.items") || off("notify.newReleases") ? [K.known] : [])];
  const users = (await chrome.storage.local.get("rx.us.users"))["rx.us.users"], keys = (Array.isArray(users) ? users : []).flatMap((u) => bases.map((b) => `${b}@${u}`));
  const have = keys.length ? Object.keys(await chrome.storage.local.get(keys)) : [];
  if (have.length) await chrome.storage.local.remove(have);
}
