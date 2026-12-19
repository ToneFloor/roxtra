// 3D view + try-on on item and bundle pages: the always-on HOOK only (it ships inside page-item.js / page-bundle.js, which are size
// budgeted). It waits for the item picture and, once that picture is on screen (one IntersectionObserver on that element, no page-wide
// observer), imports the real feature: content/item3d-ui.js (src/content/item3dUi.ts). Pages where the picture never scrolls into view
// never download it.
import { loadSettings } from "../shared/settingsCore";
import { waitFor } from "../shared/dom";

const m = /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(catalog|bundles)\/(\d+)/i.exec(location.pathname);

if (m) void loadSettings().then(async (s) => {
  if (!s["item3d.enabled"]) return;
  const host = await waitFor<HTMLElement>(".item-details-thumbnail-container", 15000);
  if (!host) return;
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    // fixed extension URL; the module mounts itself on this host
    (import(/* @vite-ignore */ chrome.runtime.getURL("content/item3d-ui.js")) as Promise<typeof import("./item3dUi")>)
      .then((ui) => ui.mount(host, { id: Number(m[2]), bundle: m[1].toLowerCase() === "bundles" }, s)).catch(() => {});
  });
  io.observe(host);
});
