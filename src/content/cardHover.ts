import { loadSettings, watchSettings, type Settings } from "../shared/settingsCore";

// These three routes share one delegated gate. No card scan, network, or viewer code until dwell.
const motion = matchMedia("(prefers-reduced-motion: reduce)");
let active: AbortController | undefined;
function stop() { active?.abort(); active = undefined; }

function enter(e: PointerEvent | FocusEvent) {
  if (document.hidden || motion.matches || !(e.target instanceof Element)) return;
  if ("pointerType" in e && e.pointerType === "touch") return;
  const card = e.target.closest<HTMLElement>(
    ".catalog-item-container .item-card-container, .current-items .item-card:not(.recommended-item) .item-card-container, .rx-pi-card, #rx-inv .rx-card");
  if (!card || (e.relatedTarget instanceof Element && card.contains(e.relatedTarget))) return;
  const link = card.matches("a") ? card as HTMLAnchorElement : card.querySelector<HTMLAnchorElement>('a[href*="/catalog/"],a[href*="/bundles/"]');
  if (!link) return;
  stop();
  const ac = active = new AbortController();
  const { signal } = ac;
  const href = link.href;
  card.addEventListener(e.type === "focusin" ? "focusout" : "pointerleave", stop, { signal });
  window.addEventListener("pagehide", stop, { signal });
  window.addEventListener("hashchange", stop, { signal });
  window.addEventListener("blur", stop, { signal });
  document.addEventListener("visibilitychange", stop, { signal });
  motion.addEventListener("change", stop, { signal });
  const timer = setTimeout(async () => {
    if (!card.isConnected || link.href !== href || !card.contains(link)) return ac.abort();
    if (card.querySelector(".catalog-item-card-animated-thumbnail-visible")) return ac.abort();
    try {
      const mod = await import(chrome.runtime.getURL("content/card-preview.js")) as typeof import("./cardPreview");
      if (signal.aborted || link.href !== href) return ac.abort();
      await mod.preview(card, link, ac);
    } catch { ac.abort(); }
  }, 350);
  signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
}

function update(s: Settings) {
  if (s["items.hover"]) {
    document.addEventListener("pointerover", enter);
    document.addEventListener("focusin", enter);
  } else {
    stop();
    document.removeEventListener("pointerover", enter);
    document.removeEventListener("focusin", enter);
  }
}
void loadSettings().then(update);
watchSettings(update);
