// PAGE-world script (content/thumb-main.js), added by content/sitemisc.ts only while "no avatar backgrounds" / "no profile frames" is on:
// asks Roblox's own thumbnail API for headshots without them. Requests made before it arrives keep them.
// Adapted from RoValra (GPL-3.0) src/content/core/xhr/intercept.js@4c2206d
import { isThumbUrl, thumbBody, thumbUrl } from "../shared/sitemisc";

(() => {
  const tag = document.currentScript as HTMLScriptElement | null;
  const bg = tag?.dataset.bg === "1", frame = tag?.dataset.frame === "1";
  const w = window as Window & { __rxThumb?: { bg: boolean; frame: boolean } };
  if (w.__rxThumb) { w.__rxThumb.bg = bg; w.__rxThumb.frame = frame; return; } // switched while the page is open
  const on = (w.__rxThumb = { bg, frame });

  const fetchRx = window.fetch;
  window.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    const url = input instanceof Request ? input.url : String(input);
    if ((on.bg || on.frame) && isThumbUrl(url)) {
      const next = thumbUrl(url, on.bg, on.frame);
      if (input instanceof Request) {
        const body = init?.body ?? (input.method === "GET" || input.method === "HEAD" ? undefined : await input.clone().text());
        input = new Request(next, new Request(input, body === undefined ? init : { ...init, body: thumbBody(body, on.bg, on.frame) as BodyInit }));
        init = undefined;
      } else {
        input = next;
        if (init?.body !== undefined) init = { ...init, body: thumbBody(init.body, on.bg, on.frame) as BodyInit };
      }
    }
    return fetchRx.call(this, input, init);
  };

  const X = XMLHttpRequest.prototype, open = X.open, send = X.send;
  const thumb = new WeakSet<XMLHttpRequest>();
  X.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    const u = String(url);
    if (isThumbUrl(u)) thumb.add(this); else thumb.delete(this);
    return (open as (...a: unknown[]) => void).call(this, method, thumb.has(this) ? thumbUrl(u, on.bg, on.frame) : url, ...rest);
  } as typeof X.open;
  X.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    return send.call(this, thumb.has(this) ? thumbBody(body, on.bg, on.frame) as XMLHttpRequestBodyInit : body);
  };
})();
