// RoValra ports, Roblox Plus and profile buttons (part of content/rvtrade-ui.js, see rvTrade.ts).
//   profile.sendTrade   - "Send Trade" on a profile when Roblox says you can trade: opens Roblox's own trade page (no write)
//   plus.sendRobux      - "Send Robux" on a profile (default OFF, acts on the account): amount, then a confirm with amount and
//                         recipient, then Roblox's own transfer service. Nothing is sent without that confirm click.
//   plus.psTooltip      - original price of a private server that is free with Plus (game pages)
//   plus.stats          - what Plus saved you (/plus)
//   plus.transferLimits - Robux you can still send today / this month (/plus)
// Adapted from RoValra (GPL-3.0) src/content/features/trading/sendTrade.js, profile/currencytransfer.js, plus/{sendRobux,stats,transferLimits}.js and games/plusPrivateServerTooltip.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import type { Settings } from "../shared/settingsCore";
import { h, injectStyle, waitFor, watchList, closeAnimated } from "../shared/dom";
import { ApiError, rbx, getUser } from "../shared/api";
import { viewerId, freshViewerId, hasPlus } from "../shared/session";
import { confirmDialog } from "../shared/confirm";
import { R, sendAmount, transferProblem, parseLimits, sentTransfers, limitStats, MONTH_MS } from "../shared/rvTrade";

const CSS = `
.rx-rvbtns{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.rx-rvbtns button{min-height:32px;padding:0 14px;border:0;border-radius:var(--rx-r2);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 13px var(--rx-font);cursor:pointer}
.rx-rvbtns button:hover{background:var(--rx-hover)}
#rx-rvp-bg{position:fixed;inset:0;z-index:100001;display:flex;align-items:center;justify-content:center;background:var(--rx-scrim)}
#rx-rvp{box-sizing:border-box;width:min(380px,calc(100% - 24px));padding:18px;border-radius:var(--rx-r3);background:var(--rx-surface-1);color:var(--rx-text);box-shadow:var(--rx-shadow-2);font:14px/1.45 var(--rx-font)}
#rx-rvp h2{margin:0 0 8px;font-size:18px;color:var(--rx-text-strong)}
#rx-rvp input{box-sizing:border-box;width:100%;padding:8px 10px;font:700 20px var(--rx-font);border:1px solid var(--rx-line-strong);border-radius:var(--rx-r2);background:var(--rx-surface-0);color:var(--rx-text-strong)}
#rx-rvp .rx-rvp-row{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;justify-content:flex-end}
#rx-rvp .rx-rvp-quick{justify-content:flex-start}
#rx-rvp button,#rx-rvp a.rx-app{min-height:32px;padding:0 14px;border:0;border-radius:var(--rx-r2);background:var(--rx-surface-3);color:var(--rx-text-strong);font:600 13px/32px var(--rx-font);cursor:pointer;text-decoration:none}
#rx-rvp button.rx-go{background:var(--rx-primary);color:var(--rx-on-primary)}
#rx-rvp .rx-bad{color:var(--rx-neg);min-height:18px;font-size:13px}
.rx-ps-orig{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;margin-left:4px;border:1px solid currentColor;border-radius:50%;font:700 10px/1 var(--rx-font);cursor:help;vertical-align:middle}
.rx-rvplus{margin:16px 0;color:var(--rx-text);font:14px/1.45 var(--rx-font)}
.rx-rvplus h3{margin:0 0 8px;font-size:16px;color:var(--rx-text-strong)}
.rx-rvplus .rx-g{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px}
.rx-rvplus .rx-c{padding:12px;border-radius:var(--rx-r3);background:var(--rx-surface-2)}
.rx-rvplus .rx-c b{display:block;font-size:22px;color:var(--rx-text-strong)}
.rx-rvplus small{display:block;margin-top:6px;color:var(--rx-text-muted)}
#rx-rvp-toast{position:fixed;top:72px;left:50%;translate:-50% 0;z-index:100003;max-width:min(480px,calc(100% - 24px));padding:10px 16px;border-radius:var(--rx-r2);background:var(--rx-surface-2);color:var(--rx-text-strong);box-shadow:var(--rx-shadow-2);font:600 14px/1.4 var(--rx-font)}
#rx-rvp-toast.rx-bad{background:var(--rx-neg);color:var(--rx-on-neg)}
`;
function toast(text: string, bad = false) {
  document.getElementById("rx-rvp-toast")?.remove();
  const t = h("div", { id: "rx-rvp-toast", role: "status", class: bad ? "rx-bad" : "" }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), bad ? 12_000 : 6000);
}

// ── Send Robux ───────────────────────────────────────────────────────────────
const TRANSFER = "https://apis.roblox.com/transfer/v1/robux-transfer";
let sending = false;
/** Amount box. Resolves the number on a real click of Review, null on Cancel. */
function askAmount(name: string, uid: number, max: number | null): Promise<number | null> {
  return new Promise((done) => {
    document.getElementById("rx-rvp-bg")?.remove();
    const input = h("input", { type: "text", inputmode: "numeric", maxlength: "9", placeholder: "0", "aria-label": "Robux to send" });
    const err = h("div", { class: "rx-bad", role: "alert" });
    const finish = (v: number | null) => { document.removeEventListener("keydown", onKey, true); closeAnimated(bg, { remove: true, backdrop: true }); done(v); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") finish(null); };
    const review = h("button", { type: "button", class: "rx-go", onclick: (e: Event) => {
      if (!e.isTrusted) return;
      const n = sendAmount(input.value, max);
      if (n === null) { err.textContent = max ? `Enter a whole number from 1 to ${max.toLocaleString("en-US")}.` : "Enter a whole number of Robux."; return; }
      finish(n);
    } }, "Review");
    const box = h("div", { id: "rx-rvp", role: "dialog", "aria-modal": "true", "aria-label": "Send Robux" },
      h("h2", null, `Send Robux to ${name}`), input,
      h("div", { class: "rx-rvp-row rx-rvp-quick" }, [25, 50, 100, 200].map((n) => h("button", { type: "button", onclick: () => { input.value = String(n); err.textContent = ""; } }, R(n)))),
      err,
      max ? h("div", null, `At most ${R(max)} per transfer.`) : null,
      h("div", { class: "rx-rvp-row" }, h("a", { class: "rx-app", href: `roblox://navigation/currency_transfer?direction=send&transferOrigination=Profile&userId=${uid}` }, "Open the Roblox app instead"),
        h("button", { type: "button", onclick: () => finish(null) }, "Cancel"), review));
    const bg = h("div", { id: "rx-rvp-bg" }, box);
    document.addEventListener("keydown", onKey, true);
    document.body.append(bg);
    input.focus();
  });
}
async function sendRobux(uid: number) {
  if (sending) return;
  sending = true;
  try {
    const viewer = await viewerId();
    if (!viewer || viewer === uid) return;
    const [user, limitsRaw] = await Promise.all([getUser(uid), rbx<unknown>(`${TRANSFER}/user-transfer-limit`, { private: true, ttl: 0, retry429: false }).catch(() => null)]);
    const amount = await askAmount(user.displayName || user.name, uid, parseLimits(limitsRaw)?.perTransfer ?? null);
    if (amount === null) return;
    const ok = await confirmDialog({
      title: `Send ${R(amount)}?`,
      body: [h("p", { style: { margin: "0 0 8px" } }, "To ", h("b", null, `${user.displayName || user.name} (@${user.name})`), `, user ID ${uid}.`), h("p", { style: { margin: "0" } }, `${amount.toLocaleString("en-US")} Robux leave your account. A sent transfer cannot be taken back.`)],
      confirm: `Send ${R(amount)}`, danger: true,
    });
    if (!ok) return;
    if ((await freshViewerId()) !== viewer) { toast("The signed-in account changed. Nothing was sent.", true); return; }
    const init = await rbx<{ transferRequestId?: unknown }>(`${TRANSFER}/initiate-transfer`, { method: "POST", body: { transferOrigin: 1, recipientId: uid }, ttl: 0, retry429: false, expectedViewer: viewer });
    const id = typeof init?.transferRequestId === "string" ? init.transferRequestId : "";
    if (!/^[\w-]{1,80}$/.test(id)) { toast("Roblox did not start the transfer. Nothing was sent.", true); return; }
    try {
      const res = await rbx<unknown>(`${TRANSFER}/process-transfer/${id}`, { method: "POST", body: { robuxAmount: amount }, ttl: 0, retry429: false, expectedViewer: viewer });
      const why = transferProblem(res);
      toast(why ?? `Sent ${R(amount)} to @${user.name}.`, !!why);
    } catch (e) {
      // no answer at all: the transfer may or may not have happened
      if (e instanceof ApiError && e.status > 0) toast(transferProblem(e.body) ?? `Roblox refused the transfer (${e.status}). Nothing was sent.`, true);
      else toast("Roblox did not answer. Check your transactions before sending again.", true);
    }
  } catch (e) {
    toast(e instanceof ApiError && e.status > 0 ? `Roblox refused (${e.status}). Nothing was sent.` : "Roblox did not answer. Nothing was sent.", true);
  } finally { sending = false; }
}

// ── profile buttons ──────────────────────────────────────────────────────────
async function profile(s: Settings) {
  const uid = Number(/\/users\/(\d+)\//.exec(location.pathname)?.[1] ?? 0);
  const viewer = await viewerId();
  if (!uid || !viewer || viewer === uid) return;
  const trade = s["profile.sendTrade"]
    ? await rbx<{ canTrade?: boolean }>(`https://trades.roblox.com/v1/users/${uid}/can-trade-with`, { private: true, ttl: 120_000, retry429: false }).then((r) => r?.canTrade === true, () => false)
    : false;
  if (!trade && !s["plus.sendRobux"]) return;
  const info = await waitFor(".user-profile-header-info", 15_000);
  if (!info) return;
  const row = h("div", { class: "rx-rvbtns" },
    trade ? h("button", { type: "button", "data-rx": "trade", onclick: () => { location.href = `/users/${uid}/trade`; } }, "Send Trade") : null,
    s["plus.sendRobux"] ? h("button", { type: "button", "data-rx": "robux", onclick: (e: Event) => { if (e.isTrusted) void sendRobux(uid); } }, "Send Robux") : null);
  const place = () => { const i = document.querySelector(".user-profile-header-info"); if (i && !i.contains(row)) i.append(row); };
  place();
  const root = info.closest(".profile-platform-container") ?? info.parentElement!;
  const mo = watchList(root, place, 50);
  setTimeout(() => mo.disconnect(), 20_000);
}

// ── private server original price ────────────────────────────────────────────
async function psTooltip() {
  if ((await hasPlus()) !== true) return;
  const price = await waitFor(".create-server-banner-text .private-server-price", 120_000);
  const universe = Number(document.getElementById("game-detail-meta-data")?.dataset.universeId ?? 0);
  if (!price || !universe || price.querySelector(".rx-ps-orig")) return;
  const r = await rbx<{ privateServerPriceRobux?: unknown }>(`https://apis.roblox.com/cloud/v2/universes/${universe}`, { ttl: 300_000, retry429: false }).catch(() => null);
  const n = Number(r?.privateServerPriceRobux);
  if (!Number.isSafeInteger(n) || n <= 0 || !price.isConnected || price.querySelector(".rx-ps-orig")) return;
  const tip = `Free with Roblox Plus. Without Plus it costs ${R(n)}.`;
  price.append(h("span", { class: "rx-ps-orig", title: tip, "aria-label": tip, tabindex: "0", role: "img" }, "i"));
}

// ── /plus: statistics and transfer limits ────────────────────────────────────
const HOST = "#roblox-subscription-container > .clip-x > .flex > .width-full.flex.flex-col.self-stretch";
const card = (label: string, value: string) => h("div", { class: "rx-c" }, label, h("b", null, value));
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v).toLocaleString("en-US") : "?");
async function plusHost(): Promise<Element | null> {
  return (await waitFor(HOST, 12_000)) ?? document.querySelector("#roblox-subscription-container") ?? document.querySelector("#content");
}
async function plusStats(box: HTMLElement) {
  const b = await rbx<Record<string, unknown>>("https://apis.roblox.com/roblox-subscriptions/v1/roblox-plus/benefits", { private: true, ttl: 300_000, retry429: false }).catch(() => null);
  if (!b || /Robux sent to friends/i.test(document.querySelector("#content")?.textContent ?? "")) return;
  box.append(h("h3", null, `You've saved ${num(b.robuxSavedWithPlus)} Robux with Plus`), h("div", { class: "rx-g" },
    card("Items bought with a Plus discount", num(b.itemsBoughtWithPlusDiscount)), card("Private servers created for free", num(b.privateServersCreatedForFree)), card("Robux sent to friends", num(b.robuxSentToFriends))),
    h("small", null, "Roblox delays these figures by about a day."));
}
async function transferRows(uid: number): Promise<unknown[]> {
  const rows: unknown[] = [];
  let cursor = "";
  for (let p = 0; p < 10; p++) {
    const page = await rbx<{ data?: { created?: string }[]; nextPageCursor?: string | null }>(
      `https://apis.roblox.com/transaction-records/v1/users/${uid}/transactions?cursor=${encodeURIComponent(cursor)}&limit=100&transactionType=CurrencyTransfer&itemPricingType=PaidAndLimited`,
      { private: true, ttl: 120_000, retry429: false });
    const data = page.data ?? [];
    rows.push(...data);
    cursor = page.nextPageCursor ?? "";
    if (!cursor || Date.parse(data[data.length - 1]?.created ?? "") < Date.now() - MONTH_MS) return rows;
  }
  throw new Error("too many transfers to add up");
}
async function transferLimits(box: HTMLElement, uid: number) {
  const limits = parseLimits(await rbx<unknown>(`${TRANSFER}/user-transfer-limit`, { private: true, ttl: 120_000, retry429: false }).catch(() => null));
  if (!limits) return;
  const rows = await transferRows(uid).catch(() => null);
  if (!rows) { box.append(h("h3", null, "Robux transfer limits"), h("div", null, `${R(limits.daily)} a day, ${R(limits.monthly)} every 30 days. Your transfer history could not be read.`)); return; }
  const st = limitStats(sentTransfers(rows, uid), limits, Date.now());
  box.append(h("h3", null, "Robux transfer limits"), h("div", { class: "rx-g" },
    card("Left today", R(st.leftDay)), card("Left in 30 days", R(st.leftMonth)), card("Sent in the last 24 hours", R(st.sentDay)), card("Sent in the last 30 days", R(st.sentMonth))),
    h("small", null, `Limits: ${R(limits.daily)} a day, ${R(limits.monthly)} every 30 days.${st.refill ? ` Next refill: ${R(st.refill.amount)} on ${new Date(st.refill.at).toLocaleString()}.` : ""} Worked out from your transfer history.`));
}
async function plusPage(s: Settings) {
  const uid = await viewerId();
  if (!uid || (!s["plus.stats"] && !s["plus.transferLimits"])) return;
  const host = await plusHost();
  if (!host || host.querySelector(".rx-rvplus")) return;
  const stats = h("section", { class: "rx-rvplus", "data-rx": "stats" }), limits = h("section", { class: "rx-rvplus", "data-rx": "limits" });
  host.append(stats, limits);
  await Promise.all([s["plus.stats"] ? plusStats(stats) : null, s["plus.transferLimits"] ? transferLimits(limits, uid) : null]);
  for (const b of [stats, limits]) if (!b.childElementCount) b.remove();
}

export async function startPlus(where: string, s: Settings): Promise<void> {
  const isProfile = where.endsWith("/profile") && (s["profile.sendTrade"] || s["plus.sendRobux"]);
  const isGame = where.startsWith("games/") && s["plus.psTooltip"];
  if (!isProfile && !isGame && where !== "plus") return;
  injectStyle("rx-rvplus", CSS);
  if (isProfile) await profile(s);
  else if (isGame) await psTooltip();
  else await plusPage(s);
}
