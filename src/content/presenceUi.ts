// Appear offline / appear "In Studio" (presence.*, both OFF). Acts on the account, so the first use on an account asks in the page.
// Offline: the worker blocks roblox.com's presence heartbeat (one declarativeNetRequest rule). Studio: an open Roblox page sends a
// Studio heartbeat every 20 s. Lazy content/presence-ui.js, imported by sitemisc.ts.
// Adapted from RoValra (GPL-3.0) src/content/features/settings/index.js (heartbeat spoofer) + public/Assets/Rules/StatusRules.json@4c2206d
import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";
import { rbx } from "../shared/api";
import { confirmDialog } from "../shared/confirm";
import { metaViewerId } from "../shared/session";
import { presenceStep, wantedPresence } from "../shared/sitemisc";

const KEY = "roxtra.presence", LAST = "rx.pulse", NO = "rx.presenceNo";
let timer = 0, asking = false;
const session = crypto.randomUUID();
const block = (on: boolean) => chrome.runtime.sendMessage({ type: "rx-presence", block: on }).catch(() => {});

function pulse(): void {
  try { // several open tabs share one heartbeat
    if (Date.now() - Number(localStorage.getItem(LAST)) < 18_000) return;
    localStorage.setItem(LAST, String(Date.now()));
  } catch { /* storage blocked: send anyway */ }
  void rbx("https://apis.roblox.com/user-heartbeats-api/pulse", { method: "POST", ttl: 0, retry429: false, expectedViewer: metaViewerId() ?? 0,
    body: { clientSideTimestampEpochMs: Date.now(), locationInfo: { studioLocationInfo: { placeId: 0 } }, sessionInfo: { sessionId: session } } }).catch(() => {});
}
function stop(): void { clearInterval(timer); timer = 0; }

async function reconcile(s: Settings): Promise<void> {
  if (window !== top) return;
  const wanted = wantedPresence(s), uid = metaViewerId();
  const ok = (await chrome.storage.local.get(KEY))[KEY] as { mode: string; uid: number } | undefined;
  const step = presenceStep(wanted, ok, uid);
  if (!wanted) sessionStorage.removeItem(NO); // switched off: ask again next time
  if (step === "clear") { stop(); await chrome.storage.local.remove(KEY); await block(false); return; }
  if (step === "run") {
    await block(wanted === "offline");
    if (wanted === "studio") { if (!timer) { pulse(); timer = window.setInterval(pulse, 20_000); } } else stop();
    return;
  }
  stop();
  if (step !== "ask" || asking || sessionStorage.getItem(NO) === wanted) return;
  asking = true;
  const offline = wanted === "offline";
  const yes = await confirmDialog({
    title: offline ? "Appear offline?" : "Appear as In Studio?",
    body: offline
      ? "ROXTRA will stop this browser from telling Roblox you are online, so friends see you as offline on the website. It can take a few minutes. Joining an experience still shows you in it, and your phone or the app can still show you online."
      : "While a Roblox page is open, ROXTRA will tell Roblox every 20 seconds that you are in Studio, and others will see that status. Joining an experience replaces it.",
    confirm: offline ? "Appear offline" : "Show In Studio", cancel: "Not now",
  });
  asking = false;
  // A page may not change an account switch itself (the worker refuses): Cancel means nothing happens and this tab stops asking.
  if (!yes) { sessionStorage.setItem(NO, wanted); return; }
  await chrome.storage.local.set({ [KEY]: { mode: wanted, uid } });
  await reconcile(await loadSettings());
}

void loadSettings().then(reconcile);
watchSettings((s) => void reconcile(s));
