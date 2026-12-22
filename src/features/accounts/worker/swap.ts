// Putting another login into the browser, and getting the old one back when that goes wrong. The states are 0.8.0's, step by step.
//
// A cookie can't be swapped atomically, so before the first write the old login goes, encrypted, into a marker in storage:
//   {had:false, target}        nobody was signed in; `target` is the hash of the login we are about to write
//   {had:true, target, enc}    somebody was; `enc` is their login, sealed for "restore:<target>"
//   {..., manual:true}         another sign-in or sign-out was seen: never restore by ourselves again, the user decides
//   {had:true, value}          from old versions, plain text; sealed as soon as we have a key
// The marker goes away only when the browser holds the right login again. While it exists, loginMark() answers null.
import { hides, readSettings } from "../../../core/worker";
import { seal, unseal, keyFits, loginOf } from "../vault/crypto";
import { type Account, AcctError, checkCookie, cleanProfile, packVault, parseVault, type Sealed, type Vault, type Who } from "../vault/format";
import { beginSwap, changed, digest, endSwap, getLive, K_MARKER, type Live, mustBe, removeLive, setLive } from "./login";
import { whoAmI } from "./roblox";

export const K_VAULT = "rx.accounts", K_KEY = "rx.accounts.key", K_PENDING = "rx.accounts.pending";
const one = async (area: chrome.storage.StorageArea, key: string): Promise<unknown> => (await area.get(key))[key];

// ── the vault in storage ──
export const rawVault = (): Promise<unknown> => one(chrome.storage.local, K_VAULT);
/** Throws Damaged: then nothing gets written either, because every change starts here. */
export const readVault = async (): Promise<Vault> => parseVault(await rawVault());
export const writeVault = (v: Vault): Promise<void> => chrome.storage.local.set({ [K_VAULT]: packVault(v) });
/** The key while unlocked. "" when there is no passphrase yet. Throws "locked". */
export async function keyFor(v: Vault): Promise<string> {
  if (!v.lock) return "";
  const k = await one(chrome.storage.session, K_KEY);
  if (typeof k === "string" && k && await keyFits(v.lock, k)) return k;
  throw new AcctError("locked", "Accounts are locked. Enter your passphrase to unlock them.");
}
/** For a message: streamer mode hides the names, also when its setting can't be read. */
export const namesShown = (): Promise<boolean> => readSettings().then((s) => !hides("ownName", s.get), () => false);
export async function savedLogin(id: string, key: string): Promise<string> {
  const a = (await readVault()).accounts.find((x) => x.id === id);
  if (!a) throw new AcctError("missing", "That account is not saved any more.");
  try { return (await loginOf(a, key)).reveal(); }
  catch { throw new AcctError("damaged", `The saved login of ${await namesShown() ? a.displayName : "that account"} can't be opened. Log in to that account again, then save it.`); }
}

// ── the marker ──
type Marker = { had?: boolean; target?: string; enc?: Sealed; value?: string; manual?: boolean } | null;
export const readMarker = async (): Promise<Marker | undefined> => await one(chrome.storage.local, K_MARKER) as Marker | undefined;
const writeMarker = (m: Marker) => chrome.storage.local.set({ [K_MARKER]: m });
export const unfinished = (): AcctError => new AcctError("restore", "Recovery is unfinished. Open Manage accounts to retry or review the backup.");
// Storage may give keys back in another order, so this reads fields, never the whole.
const snapshot = (m: Marker, live: Live | null) => digest(JSON.stringify([m?.had, m?.target, m?.manual, m?.value, m?.enc?.iv, m?.enc?.ct, live?.value]));
let question: { ticket: string; digest: string } | undefined;
export const dropQuestion = (): void => { question = undefined; };
async function finish(): Promise<void> {
  await chrome.storage.local.remove(K_MARKER);
  question = undefined;
  endSwap();
}
async function putBack(old: string | undefined, live: Live | null): Promise<void> {
  await mustBe(live?.value);
  if (old) await setLive(old, live); else await removeLive(live?.value);
  await mustBe(old);
}
/** The login in the marker, or undefined when it can't be used: then only an explicit discard is safe. */
async function loginIn(m: Marker, key: string): Promise<string | undefined> {
  if (m?.had !== true) return undefined;
  if (m.enc) return unseal(key, m.enc, "restore:" + (m.target ?? "")).catch(() => undefined);
  const plain = checkCookie(m.value);
  return plain.ok && plain.value === m.value && !m.target ? plain.value : undefined;
}

export type Question = { ticket: string; canRestore: boolean; signedIn: boolean };
/** Cleans up after a check that was cut off. By itself it only undoes exactly our own write; anything else becomes a question
 *  (`ask`), which only the Accounts page gets. */
export async function recover(ask = false): Promise<Question | undefined> {
  try {
    let m = await readMarker();
    if (m === undefined) { endSwap(); return undefined; }
    let live = await getLive();
    const ours = !!live && !m?.manual && m?.target === await digest(live.value);
    const nobody = m?.had === false && !m.enc && !m.value;
    if (nobody && !ours && !m?.manual) { await finish(); return undefined; }
    if (!ours && m?.target && !m.manual) await writeMarker(m = { ...m, manual: true });
    const key = nobody ? "" : await keyFor(await readVault());
    const old = await loginIn(m, key);
    if (old && old === live?.value) { await mustBe(old); await finish(); return undefined; }
    if (ours && (old || nobody)) {
      try { await putBack(old, live); await finish(); return undefined; }
      catch (e) {
        if (nobody && e instanceof AcctError && e.code === "changed") { await finish(); return undefined; }
        await writeMarker(m = { ...m, manual: true }); // that was the last try by ourselves: never loop on a refused write
        live = await getLive();
      }
    }
    if (old && !m?.enc && key) await writeMarker(m = { had: true, enc: await seal(key, old, "restore:") });
    if (!ask) return undefined;
    // Somebody is signed in. When it is still the account we would put back, with a login Roblox renewed meanwhile, the old one must not win.
    if (old && live && key) {
      const v = await readVault();
      for (const a of v.accounts) {
        if (a.unverified || (await loginOf(a, key).catch(() => null))?.reveal() !== old) continue;
        const now = await renewedFor(a.userId).catch(() => null);
        if (now) { await confirmSaved(a.id, key, now.value, a); await finish(); return undefined; }
        break;
      }
      live = await getLive();
    }
    question = { ticket: crypto.randomUUID(), digest: await snapshot(m, live) };
    return { ticket: question.ticket, canRestore: !!old, signedIn: !!live };
  } catch (e) {
    throw e instanceof AcctError && e.code === "locked" ? e : unfinished();
  }
}
/** What recover() would find. Changes nothing. */
export async function lookAtMarker(key: string): Promise<{ canRestore: boolean; signedIn: boolean }> {
  const m = await readMarker();
  return { canRestore: m !== undefined && !!await loginIn(m, key), signedIn: !!await getLive() };
}
/** The user's answer. It counts only for exactly the marker and login they were asked about. */
export async function answerQuestion(ticket: unknown, action: unknown): Promise<void> {
  const key = await keyFor(await readVault());
  if (!question || question.ticket !== ticket || (action !== "restore" && action !== "discard")) throw changed();
  const asked = question.digest;
  question = undefined;
  const m = await readMarker(), live = await getLive();
  if (m === undefined || await snapshot(m, live) !== asked) throw changed();
  if (action === "restore") {
    const old = await loginIn(m, key);
    if (!old) throw unfinished();
    await putBack(old, live).catch(() => { throw unfinished(); });
  } else await mustBe(live?.value);
  await finish();
}

// ── the swap ──
/** The login in the browser, when a fresh check says it is `userId`'s and it stayed in place meanwhile. */
export async function renewedFor(userId: number): Promise<Live | null> {
  const now = await getLive();
  return now && (await whoAmI())?.userId === userId && (await getLive())?.value === now.value ? now : null;
}
/** After a switch Roblox's names replace the saved ones (a file could say anything), the account counts as checked, and the saved copy
 *  follows a login Roblox renewed. Never throws: the switch happened, and leaving a renewed login later saves it again. */
async function confirmSaved(id: string, key: string, renewed: string | undefined, who: Who): Promise<void> {
  try {
    const v = await readVault(), a = v.accounts.find((x) => x.id === id);
    if (!a || a.userId !== who.userId) return;
    const { name, displayName } = cleanProfile(who), enc = renewed && v.lock ? await seal(key, renewed, id) : undefined;
    if (!a.unverified && !enc && a.name === name && a.displayName === displayName) return;
    const { unverified: _u, cookie, ...rest } = a;
    const next: Account = { ...rest, name, displayName, ...(enc ? { enc } : cookie ? { cookie } : {}) };
    await writeVault({ ...v, accounts: v.accounts.map((x) => x === a ? next : x) });
  } catch { /* see above */ }
}

/** Puts `value` in the browser, asks Roblox whose it is, and puts `before` back. Only with `target`, and only when it is that account's,
 *  does the new login stay. `value` in the answer: that login, or the newer one Roblox renewed it to meanwhile. */
export async function tryLogin(value: string, before: Live | null, key: string, target?: Account): Promise<{ who: Who | null; value: string }> {
  if (before && !key) throw new AcctError("needpass", "Set a passphrase first to protect your current login.");
  const mark = await digest(value);
  const marker: Marker = before ? { had: true, target: mark, enc: await seal(key, before.value, "restore:" + mark) } : { had: false, target: mark };
  await writeMarker(marker);
  beginSwap();
  let wrote = false, keep = false, conflict = false, mine = value;
  try {
    await mustBe(before?.value);
    wrote = true;
    await setLive(value, before);
    await mustBe(value);
    const who = await whoAmI(target ? "switch" : "current");
    if ((await getLive())?.value !== value) {
      const now = who && (!target || who.userId === target.userId) ? await renewedFor(who.userId) : null;
      if (!now) throw changed();
      mine = now.value;
    }
    if (target) {
      if (!who) throw new AcctError("expired", "Roblox no longer accepts that saved login (it expired, was logged out, or the account was banned). Your current session was not changed. Log in to that account again.");
      if (who.userId !== target.userId) throw new AcctError("mismatch", "That saved session belongs to a different Roblox account, so nothing was changed.");
      await confirmSaved(target.id, key, mine !== value ? mine : undefined, who);
      if (target.unverified || mine !== value) await mustBe(mine);
      await finish(); // the way back stays until here
      keep = true;
    }
    return { who, value: mine };
  } catch (e) {
    conflict = e instanceof AcctError && e.code === "changed";
    throw e;
  } finally {
    try {
      if (wrote && !keep) {
        const live = await getLive();
        if (live?.value !== before?.value) {
          if (conflict || live?.value !== mine) throw changed();
          await putBack(before?.value, live);
        }
      }
      if (!keep) await finish();
    } catch (e) {
      if (!conflict && !(e instanceof AcctError && e.code === "changed")) throw unfinished();
      if (before) await writeMarker({ ...marker, manual: true }); else await finish();
      throw changed();
    }
  }
}
