// Runs "show banned friends' real names and avatars" on one root element (the Home friends row, the native Friends list).
//  - Nothing is requested unless the root holds an entry Roblox shows as deleted (DOM check only).
//  - ONE users batch for the ids on screen not known yet; the picture of an entry is asked for only once that entry is on screen
//    (IntersectionObserver), through revealApi.revealImage (serialized, cached).
//  - One small MutationObserver on the root only (debounced): when Roblox redraws an entry the name/picture are painted back from memory, no request.
import { injectStyle } from "./dom";
import { shouldReveal, type Identity } from "./reveal";
import { lookupIdentities, revealImage } from "./revealApi";
import { REVEAL_CSS, applyReveal, findDeleted, restoreAll, type Found } from "./revealDom";

type Known = { ident: Identity; url: string | null; asking: boolean; nextTry: number };
const known = new Map<number, Known>();          // per bundle and page: identities and pictures already learned
const missUntil = new Map<number, number>();     // id -> ms; not asked again before this
const MISS_MS = 600_000, FAIL_MS = 60_000, RETRY_MS = 90_000;

export function startReveal(root: Element): { stop: () => void; rescan: () => void } {
  injectStyle("rx-reveal-style", REVEAL_CSS);
  let alive = true, busy = false, again = false;
  let debounce: number | undefined;
  const watching = new WeakMap<Element, number>();
  const io = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const id = watching.get(e.target);
        io?.unobserve(e.target); watching.delete(e.target);
        if (id) want(id);
      }
    }, { rootMargin: "80px" })
    : null;

  function want(id: number) {
    const k = known.get(id);
    if (!k || k.url || k.asking || Date.now() < k.nextTry) return;
    k.asking = true;
    void revealImage(id).then((url) => {
      k.asking = false;
      if (url) k.url = url; else k.nextTry = Date.now() + RETRY_MS;
      if (alive && url) paint();
    });
  }

  function paint(found: Found[] = findDeleted(root)) {
    for (const f of found) {
      const k = known.get(f.id);
      if (!k || !shouldReveal(f.sig, k.ident)) continue;
      applyReveal(f, k.ident, k.url);
      if (k.url || k.asking || Date.now() < k.nextTry) continue;
      if (io) { if (!watching.has(f.card)) { watching.set(f.card, f.id); io.observe(f.card); } } else want(f.id);
    }
  }

  async function scan(): Promise<void> {
    if (!alive) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      do {
        again = false;
        const found = findDeleted(root);
        if (!found.length) break;
        const now = Date.now();
        const need = [...new Set(found.map((f) => f.id))].filter((id) => !known.has(id) && (missUntil.get(id) ?? 0) <= now);
        if (need.length) {
          const r = await lookupIdentities(need);
          if (!alive) return;
          for (const [id, ident] of r.found) known.set(id, { ident, url: null, asking: false, nextTry: 0 });
          for (const id of need) if (!r.found.has(id)) missUntil.set(id, Date.now() + (r.failed ? FAIL_MS : MISS_MS));
        }
        paint(); // the page may have changed while waiting: look again
      } while (again && alive);
    } finally { busy = false; }
  }

  const mo = new MutationObserver(() => { clearTimeout(debounce); debounce = window.setTimeout(() => { void scan(); }, 300); });
  mo.observe(root, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["src", "href", "id"] });
  void scan();

  return {
    rescan: () => { void scan(); },
    stop: () => { alive = false; mo.disconnect(); io?.disconnect(); clearTimeout(debounce); restoreAll(root); },
  };
}
