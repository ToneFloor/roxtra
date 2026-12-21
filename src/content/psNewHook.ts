// PAGE-world script (content/psnew-hook.js), inserted by psNew.ts only while servers.psAutoFriends is on: tells the content script when
// Roblox's own page creates a private server (POST games.roblox.com/v1/games/vip-servers/<universe>). It reads that one answer and nothing else.
// Adapted from RoValra (GPL-3.0) src/content/core/xhr/intercept.js (rovalra-private-server-created)@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
(() => {
  const w = window as Window & { __rxPsHook?: boolean };
  if (w.__rxPsHook) return;
  w.__rxPsHook = true;
  const hit = (method: unknown, url: unknown) => String(method).toUpperCase() === "POST" && /^https:\/\/games\.roblox\.com\/v1\/games\/vip-servers\/\d+/.test(String(url));
  const tell = (text: string) => document.dispatchEvent(new CustomEvent("rx-ps-created", { detail: text }));
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    if (hit(method, url)) this.addEventListener("load", () => {
      if (this.status !== 200) return;
      try { tell(this.responseType === "json" ? JSON.stringify(this.response) : this.responseText); } catch { /* unreadable answer */ }
    });
    return (open as (...a: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;
  const real = window.fetch;
  window.fetch = function (this: unknown, input: RequestInfo | URL, init?: RequestInit) {
    const p = real.call(window, input, init);
    const req = input instanceof Request ? input : null;
    if (hit(init?.method ?? req?.method ?? "GET", req ? req.url : input)) void p.then((r) => (r.ok ? r.clone().text().then(tell) : undefined)).catch(() => {});
    return p;
  };
})();
