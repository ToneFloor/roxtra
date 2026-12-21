// Who may ask for what. Web pages and our own content scripts can't reach an account operation at all.
import { readSettings } from "../../../core/settings/store";
import { WWW } from "./login";

export const PAGE = "/options/accounts.html";
export const FRAME = "/options/switcher.html"; // the only account page www.roblox.com can frame
const FRAME_OPS = new Set(["state", "switch", "unlock", "saveCurrent", "addAnother"]);
type Sender = chrome.runtime.MessageSender;
/** Our own address. Never the secret one that getURL gives for a web-accessible file. */
export const ownUrl = (path: string): string => { const u = new URL(chrome.runtime.getURL("/")); return `${u.protocol}//${u.host}${path}`; };

/** The Accounts page as a whole tab, or the window framed in a www.roblox.com tab. */
export function mayAsk(sender: Sender, op: string): boolean {
  if (!sender.url || !URL.canParse(sender.url)) return false;
  const u = new URL(sender.url), own = new URL(chrome.runtime.getURL("/")), framed = !!sender.frameId;
  if (u.protocol !== own.protocol || u.host !== own.host) return false; // a frame opened at its secret address still reports this one
  if (u.pathname === PAGE) return !framed && op !== "addAnother";
  return u.pathname === FRAME && framed && FRAME_OPS.has(op) && !!sender.tab?.url?.startsWith(WWW);
}

// A window counts only while the tab has a record of it: written when our script opened it after a real click, with a token our script gave
// its own frame and the page document it belongs to. So a page that frames the switcher by itself gets nothing, and a record dies with its page.
// No listener for navigations or closed tabs: those would wake the worker for nothing.
const WIN = "rx.accounts.window.";
const TOKEN = /^[0-9a-f]{32}$/;
type Win = { token: string; doc?: string; at: number };
const windows = async (): Promise<[string, Win][]> => {
  const s = chrome.storage.session as chrome.storage.StorageArea & { getKeys?(): Promise<string[]> };
  const names = (s.getKeys ? await s.getKeys() : Object.keys(await s.get(null))).filter((k) => k.startsWith(WIN));
  return names.length ? Object.entries(await s.get(names)) as [string, Win][] : [];
};
/** Our script in the top frame of a www.roblox.com tab opened or closed the window. false: not for us. */
export async function windowMoved(m: { open?: unknown; token?: unknown }, sender: Sender): Promise<boolean> {
  const tab = sender.tab?.id;
  if (tab == null || sender.frameId !== 0 || !sender.url?.startsWith(WWW) || sender.tab?.incognito) return false;
  if (m.open !== true) { await chrome.storage.session.remove(WIN + tab); return true; }
  if (typeof m.token !== "string" || !TOKEN.test(m.token) || (await readSettings()).get("accounts.enabled") !== true) return false;
  await chrome.storage.session.set({ [WIN + tab]: { token: m.token, at: Date.now(), ...(sender.documentId ? { doc: sender.documentId } : {}) } satisfies Win });
  return true;
}
/** The framed page asking is the one our script made, in the page that opened it. */
export async function isOurWindow(sender: Sender, token: unknown): Promise<boolean> {
  const tab = sender.tab?.id;
  if (tab == null) return false;
  const w = (await chrome.storage.session.get(WIN + tab))[WIN + tab] as Win | undefined;
  if (!w || !TOKEN.test(w.token) || token !== w.token) return false;
  if (w.doc) {
    const top = await chrome.webNavigation.getFrame({ tabId: tab, frameId: 0 }).catch(() => null);
    if (top?.documentId !== w.doc) { await chrome.storage.session.remove(WIN + tab); return false; }
  }
  return soleFrame(tab, sender);
}
type Context = { frameId: number; documentId?: string; documentUrl?: string };
/** Exactly one switcher in the tab, and it asks. Firefox can't list them: there the token alone decides. */
async function soleFrame(tab: number, sender: Sender): Promise<boolean> {
  const rt = chrome.runtime as typeof chrome.runtime & { getContexts?(f: object): Promise<Context[]> };
  if (!rt.getContexts) return true;
  const base = ownUrl(FRAME), isFrame = (u = "") => u === base || u.startsWith(base + "?") || u.startsWith(base + "#");
  try {
    const [f, more] = (await rt.getContexts({ contextTypes: ["TAB"], tabIds: [tab] })).filter((c) => isFrame(c.documentUrl));
    if (f) return !more && f.frameId > 0 && f.frameId === sender.frameId && (!sender.documentId || f.documentId === sender.documentId);
    // Vivaldi lists nothing inside tabs. The worker's client list has them, without their tab: so one in the whole browser.
    const cl = (globalThis as { clients?: { matchAll(o: object): Promise<{ url: string }[]> } }).clients;
    if (!cl) return false;
    const n = (await cl.matchAll({ includeUncontrolled: true, type: "window" })).filter((c) => isFrame(c.url)).length;
    if (n === 1) return true;
    // Two windows in two tabs would block each other for good: keep the newest. The other sees its record go, and closes.
    const old = (await windows()).sort((a, b) => b[1].at - a[1].at).slice(1).map(([k]) => k);
    if (old.length) await chrome.storage.session.remove(old);
  } catch { /* can't tell: no */ }
  return false;
}
