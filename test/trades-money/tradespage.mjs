// Roblox's trades page for all tests of this area, in its real shape (read from the live page on 24 Dec 2026): made-up trades in, page out.
// A trade: { id, created, offers: [{ user, robux, userAssets, bundles }, …] }, as in v2.mjs. `mine` is the user's own side, whoever comes first.
//   In a browser:  html(tradesPage({ Inbound: [t1, t2] }), { css: CSS })       world.mjs; `window.trades` can be changed, a press on a chip shows it
//   In Node:       const app = nodePage(page, { Inbound: [t1, t2] })           on a page of kit.mjs
export const TABS = ["Inbound", "Outbound", "Completed", "Inactive"], ME = 10;
/** The site's words in two languages: nothing may hang on them. */
export const EN = { tabs: ["Received", "Sent", "Completed", "Closed"], numbers: "en-US", heading: "Trade with", give: "Items you will give", get: "Items you will receive", offered: "Robux Offered (After 30% fee):", total: "Total Value:", accept: "Accept", counter: "Counter", decline: "Decline", cancel: "Cancel", make: "Make Offer" };
export const DE = { tabs: ["Erhalten", "Gesendet", "Fertig", "Geschlossen"], numbers: "de-DE", heading: "Handel mit", give: "Du gibst", get: "Du bekommst", offered: "Angebotene Robux (nach 30 % Abzug):", total: "Gesamtwert:", accept: "Annehmen", counter: "Gegenangebot", decline: "Ablehnen", cancel: "Abbrechen", make: "Angebot machen" };
const PIC = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";

/** Everything the page draws, in one function: a browser gets its text, so it uses nothing from outside. */
function kit(PIC, ME, W) {
  const sides = (t) => { const [a, b] = t.offers; return a.user.id === ME ? [a, b] : [b, a]; }, num = (n) => n.toLocaleString(W.numbers);
  const things = (o) => [...(o.userAssets ?? []).map((a) => ({ ...a, path: "catalog", id: a.assetId })), ...(o.bundles ?? []).map((b) => ({ ...b, path: "bundles", id: b.assetId ?? b.id }))];
  const line = (words, icon, n, id = "") => `<div class="robux-line"><span class="text-lead">${words}</span><span class="robux-line-amount"><span class="${icon}"></span><span${id} class="text-robux-lg robux-line-value">${num(n)}</span></span></div>`;
  const row = (t) => { const u = sides(t)[1].user, a = u.id ? `<a href="/users/${u.id}/profile" target="_self" class="avatar-card-link">` : "";
    return `<div class="trade-row" role="button" tabindex="0" data-id="${t.id}"><div role="separator" class="trade-row-divider"></div><div class="trade-row-container"><div class="trade-row-details"><div>
      <div class="avatar avatar-headshot avatar-headshot-sm">${a}<span class="thumbnail-2d-container avatar-card-image"><img src="${PIC}" alt=""></span>${a && "</a>"}</div>
      <div class="text-lead">${u.displayName || u.name}</div><div class="text-date-hint">Open</div><span class="font-caption-body text-date-hint text trade-sent-date">${new Date(t.created ?? 0).toLocaleDateString(W.numbers)}</span></div></div></div></div>`; };
  // no picture in it: on the real page our values are often there first
  const card = (i) => `<li class="list-item item-card trade-item-card"><div class="list-item item-card grid-item-container"><div class="item-card-container"><a href="https://www.roblox.com/${i.path}/${i.id}/x" target="_self" class="item-card-link">
    <div class="item-card-link"><div class="item-card-thumb-container"><div class="item-card-thumb-container-inner"><span class="thumbnail-2d-container"></span>${i.serialNumber ? `<span class="limited-number-container"><span>#</span><span class="limited-number">${i.serialNumber}</span></span>` : ""}</div></div></div>
    <div class="item-card-caption"><div class="item-card-name-link"><div class="item-card-name" title="${i.name}">${i.name}</div></div><div class="text-overflow item-card-price"><span class="icon-robux-16x16"></span><span class="text-robux-tile">${num(i.recentAveragePrice ?? 0)}</span></div></div></a></div></div></li>`;
  const offer = (words, o) => { const all = things(o), after = o.robux - Math.ceil(o.robux * 0.3), rap = all.reduce((s, i) => s + (i.recentAveragePrice ?? 0), 0);
    return `<div class="trade-list-detail-offer"><div role="separator" class="trade-offer-divider"></div><h3 class="trade-list-detail-offer-header">${words}</h3><ul class="hlist item-cards item-cards-stackable">${all.map(card).join("")}</ul>
      <div>${o.robux ? line(W.offered, "icon-robux-gray-16x16", after) : ""}${line(W.total, "icon-robux-16x16", rap + (o.robux ?? 0))}</div></div>`; };
  const button = (words, strong) => `<button type="button" class="foundation-web-button ${strong ? "bg-action-emphasis" : "bg-action-standard"}"><span>${words}</span></button>`;
  /** `tab`: its number, for the buttons. Without it: the trade is still read, and only the heading is there. */
  const opened = (t, tab) => { const [mine, theirs] = sides(t), u = theirs.user, name = `${W.heading} <span class="element">${u.displayName || u.name}</span><span class="connector">@</span><span class="element">${u.name}</span>`;
    const b = tab === 0 ? [button(W.accept, true), button(W.counter), button(W.decline)] : tab === 1 ? [button(W.cancel)] : [];
    return `<div><h2 class="trades-header-nowrap font-title">${u.id ? `<a class="paired-name" href="/users/${u.id}/profile" target="_blank">${name}</a>` : `<span class="paired-name">${name}</span>`}</h2><div class="text-label">12/29/2026</div>
      ${tab === undefined ? `<div class="spinner"></div>` : `<div class="col-xs-12">${offer(W.give, mine)}${offer(W.get, theirs)}</div><div class="trade-buttons">${b.join("")}</div>`}</div>`; };
  const dialog = (words) => `<div role="dialog" class="foundation-web-dialog-content"><button class="x-close" aria-label="Close"></button><div><h2>${words}</h2><p>…</p></div><div class="flex gap-x-small">${button(words, true)}${button(W.cancel)}</div><p class="x-note">…</p></div>`;
  return { row, opened, dialog };
}
/** What the page does: a press on a chip empties the list at once and draws it anew, 25 trades at a time; the first row opens by itself; one that was agreed to goes. `make`: HTML in, element out. */
function drive(app, make, K, trades, { wait = 0, phone = false } = {}) {
  const TABS = ["Inbound", "Outbound", "Completed", "Inactive"], q = (s) => app.querySelector(s), left = q(".trade-row-list"), rows = q("#trade-row-scroll-container"), pane = q(".trades-list-detail"), chips = () => [...app.querySelectorAll(".trade-filter-chips button")];
  const empty = (e) => { for (const k of [...e.children]) k.remove(); }, spin = (e) => e.append(make(`<div class="spinner"></div>`)), soon = (run) => (wait ? setTimeout(run, wait) : run());
  let at = -1, turn = 0, had = [], sent = 0, busy = false;
  const S = { sent: () => sent, rows: () => [...rows.children].filter((e) => e.matches(".trade-row")) };
  const ask = (words, yes) => { const d = make(K.dialog(words)), [ok, no] = d.querySelector(".gap-x-small").children, x = d.querySelector(".x-close"); for (const b of [no, x]) b.addEventListener("click", () => d.remove()); ok.addEventListener("click", () => { sent++; d.remove(); yes(); }); app.ownerBody.append(d); };
  /** Roblox takes this one row out, reads nothing, and opens the first that is left. */
  S.take = (id) => { had = had.filter((t) => t.id !== id); for (const e of S.rows()) if (e.getAttribute("data-id") === String(id)) e.remove(); empty(pane); if (S.rows()[0] && !phone) S.open(S.rows()[0]); };
  S.open = (el) => { const t = had.find((x) => String(x.id) === el.getAttribute("data-id")), mine = ++turn;
    for (const e of S.rows()) e.setAttribute("class", e === el ? "trade-row selected" : "trade-row");
    if (phone) left.remove();
    empty(pane); pane.append(make(K.opened(t)));
    soon(() => { if (mine !== turn) return; const it = make(K.opened(t, at)); empty(pane); pane.append(it);
      [...it.querySelector(".trade-buttons").children].forEach((x) => x.addEventListener("click", () => ask(x.textContent, () => S.take(t.id)))); }); };
  S.back = () => { empty(pane); app.append(left); draw(had); }; // on a phone: the same trades, new elements
  const draw = (list) => { empty(rows); add(list); };
  const add = (list) => { for (const t of list) { const e = make(K.row(t)); e.addEventListener("click", () => S.open(e)); rows.append(e); } };
  /** The user scrolls to the end: 25 more, or what there is. */
  S.scroll = () => { const more = trades()[TABS[at]].filter((t) => !had.some((x) => x.id === t.id)).slice(0, 25); had = [...had, ...more]; add(more); };
  S.press = (n) => { if (busy && n === at) return; busy = true; at = n; turn++; const mine = turn; chips().forEach((c, i) => c.setAttribute("aria-pressed", String(i === n))); empty(rows); empty(pane); spin(rows);
    soon(() => { if (mine !== turn) return; busy = false; had = (trades()[TABS[n]] ?? []).slice(0, 25); draw(had); if (had[0] && !phone) S.open(S.rows()[0]); }); };
  chips().forEach((c, i) => c.addEventListener("click", () => S.press(i)));
  return S;
}
const frame = (W) => `<div class="trades-react"><div class="trade-row-list"><div class="trades-header"><h1>Trades</h1></div><div class="trade-filter-chips"><div class="trade-filter-chips-scroll" role="group">${W.tabs.map((w, i) => `<button type="button" aria-pressed="${!i}">${w}</button>`).join("")}</div></div><div id="trade-row-scroll-container"></div></div><div class="col-xs-12 col-sm-8 trades-list-detail"></div></div>`;
const full = (trades) => Object.fromEntries(TABS.map((t) => [t, trades[t] ?? []]));

// ── in a browser ──
// The sizes of an opened trade are the real ones, measured on 24 Dec 2026 on a page of 1600 px, and of 700 px for the narrow form.
export const CSS = `.trades-react{display:flex;gap:24px}.trade-row-list{width:340px}.trades-list-detail{flex:1;min-width:0}.trades-list-detail .col-xs-12{width:752px;max-width:100%}.trade-list-detail-offer{width:568px}.trade-buttons{display:flex;gap:12px}.trade-buttons button{height:40px}.trade-row-details>div{display:flex;align-items:center;gap:8px;padding:8px}.trade-row img{width:40px;height:40px}
.item-cards{overflow:hidden;list-style:none;margin:0;padding:0}.trade-item-card{display:inline-block;vertical-align:top;box-sizing:border-box;width:142px;height:240px;padding:5px;font:14px/20px sans-serif}.trade-item-card .grid-item-container{box-sizing:border-box;width:132px;height:240px;padding:5px 3px}.item-card-container{position:relative;height:230px}
.item-card-link{display:block;color:inherit;text-decoration:none}.item-card-thumb-container{width:126px;height:126px;background:#8883}.item-card-caption{padding-top:12px}.item-card-name{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
@media (max-width:767px){.trades-react{display:block}.trade-row-list{width:auto}.trade-item-card{width:187px;height:auto;padding:0}.trade-item-card .grid-item-container{width:150px;height:auto;padding:0 0 2px}.item-card-container{height:auto;padding-bottom:5px}.item-card-caption{padding-top:21px}}
.foundation-web-dialog-content{position:fixed;z-index:9;top:120px;left:410px;width:420px;box-sizing:border-box;padding:20px;border-radius:8px;background:#202227;color:#e6e6e6}.light-theme .foundation-web-dialog-content{background:#fff;color:#202227;box-shadow:0 2px 24px #0004}.foundation-web-dialog-content .flex{display:flex;gap:12px}.foundation-web-dialog-content .flex button{flex:1;height:40px}
.trade-request-item{display:inline-block;width:112px}`;
const script = (W, body) => `<script>{const K=(${kit})(${JSON.stringify(PIC)},${ME},${JSON.stringify(W)}),make=(s)=>{const t=document.createElement("template");t.innerHTML=s;return t.content.firstElementChild};${body}}</script>`;
/** `open`: the tab at the start. `at`: ms until Roblox's first answer. `wait`: until each other one. On the page: window.trades, and window.roblox to press, scroll and take. */
export const tradesPage = (trades, { words = EN, open = "Inbound", at = 0, wait = 0, phone = false } = {}) => `<div id="trades-web-app">${frame(words)}</div>${script(words, `window.trades=${JSON.stringify(full(trades))};const app=document.querySelector(".trades-react");app.ownerBody=document.body;window.roblox=(${drive})(app,make,K,()=>window.trades,${JSON.stringify({ wait, phone })});setTimeout(()=>roblox.press(${TABS.indexOf(open)}),${at});`)}`;
/** /users/<id>/trade. `give` and `get`: { userAssets, bundles, robux (as typed) }. `extra`: for the window's list of slots, to leave something odd in it. */
export const makingPage = (give, get, { words = EN, late = 0 } = {}) => {
  const slot = (path) => (i) => `<div class="trade-request-item"><img src="${PIC}" width="92" height="92" alt=""><div class="item-name"><a ${i.assetId ? `href="/${path}/${i.assetId}/x"` : ""}>${i.name}</a></div><div class="item-value"><span class="icon-robux-16x16"></span><span class="text-robux">${i.recentAveragePrice ? i.recentAveragePrice.toLocaleString(words.numbers) : ""}</span></div></div>`;
  const side = (title, o) => { const all = [...(o.userAssets ?? []).map(slot("catalog")), ...(o.bundles ?? []).map(slot("bundles"))]; return `<div class="trade-request-window-offer"><h2>${title}</h2>${all.join("")}${Array.from({ length: 4 - all.length }, (_, i) => `<div class="trade-request-item ${i ? "draggable-border" : "blank-item"}"></div>`).join("")}
    <div class="robux-input-group"><input name="robux" value="${o.robux ?? ""}"></div><div class="robux-line"><span>${words.offered}</span><span class="robux-line-amount"><span class="icon-robux-gray-16x16"></span><span class="robux-line-value">0</span></span></div></div>`; };
  return `<div class="trades-react trade-request-react"><h1>${words.heading} <span class="paired-name">Bob</span></h1><div class="trade-request-window">${side("Your Offer", give)}${side("Your Request", get)}<button type="button" class="bg-action-emphasis" id="make">${words.make}</button><button type="button" id="other">Other</button></div></div>
  ${script(words, `window.sent=0;const box=(w)=>{const d=make(K.dialog(w)),[ok,no]=d.querySelector(".gap-x-small").children;ok.onclick=()=>{window.sent++;d.remove()};no.onclick=()=>d.remove();document.body.append(d)};document.querySelector("#make").onclick=()=>setTimeout(box,${late},"${words.make}");document.querySelector("#other").onclick=()=>box("Other");`)}`;
};

// ── in Node ──
/** HTML to elements of kit.mjs's page: only what is written above, so no odd quotes. Its script stays out. */
export const maker = (el) => (html) => {
  const top = el("div"), at = [top];
  for (const [, shut, tag, attrs, text] of html.replace(/<script>[^]*/, "").matchAll(/<(\/)?([\w-]+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>|([^<]+)/g)) {
    if (text !== undefined) { if (text.trim()) at.at(-1).append(text); } else if (shut) at.pop(); else {
      const e = el(tag, Object.fromEntries([...attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, k, v]) => [k, v ?? ""])));
      if (tag === "input") e.value = e.getAttribute("value");
      at.at(-1).append(e); if (!/^(img|input)$/.test(tag)) at.push(e);
    }
  }
  return top.children[0];
};
/** `trades`: { Inbound: [...] }, read at each press. Gives the page's own hands: press(n), open(row), take(id), scroll(), back(), rows(). */
export function nodePage(page, trades, { words = EN, open = "Inbound", ...how } = {}) {
  const make = maker(page.el), K = kit(PIC, ME, words), app = make(frame(words)), root = page.el("div", { id: "content" }, app);
  page.body.append(root); app.ownerBody = page.body;
  const P = drive(app, make, K, () => full(trades), how);
  P.press(TABS.indexOf(open));
  return Object.assign(P, { app, chips: () => [...app.querySelectorAll(".trade-filter-chips button")] });
}
