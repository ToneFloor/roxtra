// Retro Home greeting (setting `home.greeting`, default OFF): old Roblox's "Hello, <name>!" at the top of /home, with the
// viewer's headshot and a "message of the day" that changes on every load (never the same one twice in a row).
// Lazy ES module (content/motd-ui.js): pages/home.ts import()s it only once the setting is on. The built-in messages are a second
// lazy module (content/motd-data.js, built from messages/motd.txt) loaded only when the message source uses them.
// Requests: none for the names (the page's own meta user-data); one batched headshot lookup per day (URL kept in localStorage).
// Streamer mode: the name, avatar, @username and any message that shows the name are blurred by the "Your username" part (streamer.ts).
import { h, injectStyle, waitFor } from "../shared/dom";
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { getUser, thumb } from "../shared/api";
import { viewerId } from "../shared/session";
import { fillMessage, messagePool, pickMessage, usesName } from "../shared/motd";

const ROOT_ID = "rx-motd";
const STYLE_ID = "rx-motd-style";
const LAST_KEY = "rx.motd.last";   // localStorage: the template shown last time (so the next load picks another)
const HEAD_KEY = "rx.motd.head";   // localStorage: {uid, url, t} headshot URL, kept a day
const HEAD_TTL = 86_400_000;
const onHome = () => /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?home(?:\/|$)/i.test(location.pathname);

// Height is fixed so filling the box (text, then the avatar) never moves the page below it.
const CSS = `
#rx-motd{order:-1;box-sizing:border-box;height:112px;margin:0 0 var(--rx-s4);padding:var(--rx-s2) 0;display:flex;align-items:center;justify-content:center;font-family:var(--rx-font);color:var(--rx-text)}
#rx-motd .rx-motd-in{display:flex;align-items:center;gap:var(--rx-s4);min-width:0;max-width:100%;animation:rx-fade-in var(--rx-dur-3) var(--rx-ease) both}
#rx-motd .rx-motd-av{flex:none;width:80px;height:80px;border-radius:50%;overflow:hidden;background:var(--rx-surface-3)}
#rx-motd .rx-motd-av img{display:block;width:100%;height:100%;opacity:0;transition:opacity var(--rx-dur-3) var(--rx-ease)}
#rx-motd .rx-motd-av img.rx-on{opacity:1}
#rx-motd .rx-motd-tx{display:flex;flex-direction:column;gap:2px;min-width:0}
#rx-motd .rx-motd-hi{margin:0;font:700 32px/1.15 var(--rx-font);color:var(--rx-text-strong);letter-spacing:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rx-motd .rx-motd-user{font:400 14px/1.3 var(--rx-font);color:var(--rx-text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#rx-motd .rx-motd-msg{margin:0;max-width:640px;font:400 16px/1.35 var(--rx-font);color:var(--rx-text);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
`;

const ls = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } },
};

let builtin: readonly string[] | null = null;
async function loadBuiltin(): Promise<readonly string[]> {
  if (builtin) return builtin;
  try {
    const m = await (import(/* @vite-ignore */ chrome.runtime.getURL("content/motd-data.js")) as Promise<{ MOTD: readonly string[] }>);
    builtin = Array.isArray(m.MOTD) ? m.MOTD : [];
  } catch { return []; } // extension reloaded: no built-in messages this time
  return builtin;
}

type Who = { uid: number; displayName: string; username: string };
async function who(): Promise<Who | null> {
  const uid = await viewerId();
  if (!uid) return null;
  const meta = document.querySelector<HTMLElement>('meta[name="user-data"]');
  let displayName = meta?.dataset.displayname?.trim() ?? "", username = meta?.dataset.name?.trim() ?? "";
  if (!displayName && !username) { // no names on the page: one cached users lookup
    const u = await getUser(uid).catch(() => null);
    displayName = u?.displayName ?? ""; username = u?.name ?? "";
  }
  return { uid, displayName, username };
}

async function headshot(uid: number, fresh = false): Promise<string | null> {
  if (!fresh) {
    try {
      const c = JSON.parse(ls.get(HEAD_KEY) ?? "null") as { uid: number; url: string; t: number } | null;
      if (c && c.uid === uid && /^https:\/\//.test(c.url) && Date.now() - c.t < HEAD_TTL) return c.url;
    } catch { /* corrupt cache */ }
  }
  const url = await thumb("users/avatar-headshot", uid, "150x150").catch(() => null);
  if (url && /^https:\/\//.test(url)) ls.set(HEAD_KEY, JSON.stringify({ uid, url, t: Date.now() }));
  return url;
}

let tpl: string | null = null, tplKey = ""; // the template picked for this page load (kept across setting changes that do not touch the source)
let gen = 0;

async function render(s: Settings): Promise<void> {
  const my = ++gen;
  if (s["home.greeting"] !== true || !onHome()) { document.getElementById(ROOT_ID)?.remove(); document.getElementById(STYLE_ID)?.remove(); return; }
  const viewer = await who();
  if (my !== gen || !viewer) return;
  injectStyle(STYLE_ID, CSS);
  const root = await mount();
  if (my !== gen || !root) return;

  const source = String(s["home.greetingSource"] ?? "builtin"), mine = String(s["home.greetingMine"] ?? "");
  const key = source + "\u0000" + mine;
  if (key !== tplKey) {
    tplKey = key;
    const pool = messagePool(source, source === "builtin" || source === "both" ? await loadBuiltin() : [], mine);
    if (my !== gen) { tplKey = ""; return; }
    tpl = pickMessage(pool, ls.get(LAST_KEY));
    if (tpl) ls.set(LAST_KEY, tpl);
  }
  const name = viewer.displayName || viewer.username || "friend";
  const msg = tpl ? fillMessage(tpl, { displayName: viewer.displayName, username: viewer.username, hour: new Date().getHours() }) : "";

  const kids: HTMLElement[] = [];
  if (s["home.greetingAvatar"] !== false) {
    const img = h("img", { alt: "", width: 80, height: 80, decoding: "async" });
    img.addEventListener("load", () => img.classList.add("rx-on"));
    let retried = false;
    img.addEventListener("error", () => { // a day-old CDN URL can expire: ask once more
      if (retried) return; retried = true;
      void headshot(viewer.uid, true).then((u) => { if (u && img.isConnected) img.src = u; });
    });
    kids.push(h("div", { class: "rx-motd-av" }, img));
    void headshot(viewer.uid).then((u) => { if (u && img.isConnected) img.src = u; });
  }
  kids.push(h("div", { class: "rx-motd-tx" },
    h("h2", { class: "rx-motd-hi" }, `Hello, ${name}!`),
    s["home.greetingUsername"] === true && viewer.username ? h("div", { class: "rx-motd-user" }, "@" + viewer.username) : null,
    msg ? h("p", { class: "rx-motd-msg" + (tpl && usesName(tpl) ? " rx-motd-named" : ""), title: msg }, msg) : null));
  root.replaceChildren(h("div", { class: "rx-motd-in" }, kids));
}

let guard: MutationObserver | null = null, remounts = 0;
/** The box sits right above the friends row (or first in the Home sections). If Roblox re-renders the list and drops it, put it back (a few times at most). */
async function mount(): Promise<HTMLElement | null> {
  const have = document.getElementById(ROOT_ID);
  if (have?.isConnected) return have;
  const box = await waitFor<HTMLElement>("#HomeContainer .game-home-page-container", 20000);
  if (!box) return null;
  const again = document.getElementById(ROOT_ID);
  if (again?.isConnected) return again;
  const root = h("div", { id: ROOT_ID, "aria-label": "Greeting" });
  const friends = box.querySelector(".friend-carousel-container");
  if (friends?.parentElement) friends.before(root); else box.prepend(root);
  guard?.disconnect();
  const parent = root.parentElement!;
  guard = new MutationObserver(() => {
    if (root.isConnected) return;
    guard?.disconnect(); guard = null;
    if (++remounts <= 5) void loadSettings().then(render);
  });
  guard.observe(parent, { childList: true }); // this one list only, never the page
  return root;
}

const KEYS = ["home.greeting", "home.greetingAvatar", "home.greetingUsername", "home.greetingSource", "home.greetingMine"];
let sig = "";
if (onHome()) {
  void loadSettings().then((s) => { sig = JSON.stringify(KEYS.map((k) => s[k])); return render(s); });
  watchSettings((s) => {
    const next = JSON.stringify(KEYS.map((k) => s[k]));
    if (next === sig) return; // another feature's setting changed: leave the greeting alone (no re-pick, no fade)
    sig = next;
    if (s["home.greeting"] !== true) { guard?.disconnect(); guard = null; }
    void render(s);
  });
}
