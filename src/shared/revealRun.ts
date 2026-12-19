// Runs "show banned friends' real names and avatars" on one root element (the Home friends row, the native Friends list).
//  - Nothing is requested unless the root holds an entry Roblox shows as deleted (DOM check only).
//  - ONE users batch for the ids on screen not known yet; the picture of an entry is asked for only once that entry is on screen
//    (IntersectionObserver), through revealApi.revealImage (serialized, cached).
//  - One small MutationObserver on the root only (debounced): when Roblox redraws an entry the name/picture are painted back from memory, no request.
import { injectStyle } from "./dom";
import { shouldReveal, type Identity } from "./reveal";
import { thumb } from "./api";
import { lookupIdentities, revealImage } from "./revealApi";
import { REVEAL_CSS, WAIT, applyReveal, findDeleted, restoreAll, type Found, type Native } from "./revealDom";

type Known = { ident: Identity; banned: boolean; url: string | null; asking: boolean; nextTry: number };
// per bundle and page: identities and pictures learned, and id -> ms not asked again before. The users batch and the users GET (Unavailable
// cards, `check`) never stand in for each other: only the GET says whether a user is banned.
const batch = { known: new Map<number, Known>(), miss: new Map<number, number>() };
const checked = { known: new Map<number, Known>(), miss: new Map<number, number>() };
const store = (f: Found) => (f.sig.check ? checked : batch);
const MISS_MS = 600_000, FAIL_MS = 60_000, RETRY_MS = 90_000;

export function startReveal(root: Element, native?: Native): { stop: () => void; rescan: () => void } {
  injectStyle("rx-reveal-style", REVEAL_CSS);
  let alive = true, busy = false, again = false;
  let debounce: number | undefined;
  const watching = new WeakMap<Element, Known>();
  const io = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue;
        const k = watching.get(e.target);
        io?.unobserve(e.target); watching.delete(e.target);
        if (k) want(k);
      }
    }, { rootMargin: "80px" })
    : null;

  function want(k: Known) {
    const id = k.ident.id;
    if (k.url || k.asking || Date.now() < k.nextTry) return;
    k.asking = true;
    // a banned user's picture is rebuilt; an active one has Roblox's own thumbnail
    void (k.banned ? revealImage(id) : thumb("users/avatar", id, "150x150")).then((url) => {
      k.asking = false;
      if (url) k.url = url; else k.nextTry = Date.now() + RETRY_MS;
      if (alive && url) paint();
    });
  }

  function paint(found: Found[] = findDeleted(root, native)) {
    for (const f of found) {
      const k = store(f).known.get(f.id);
      if (!k || !shouldReveal(f.sig, k.ident)) continue;
      applyReveal(f, k.ident, k.url, k.banned);
      if (k.url || k.asking || Date.now() < k.nextTry) continue;
      if (io) { if (watching.get(f.card) !== k) { watching.set(f.card, k); io.observe(f.card); } } else want(k); // a reused card follows its new user
    }
  }

  async function scan(): Promise<void> {
    if (!alive) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      do {
        again = false;
        const found = findDeleted(root, native);
        if (!found.length) break;
        const now = Date.now();
        const ask = (s: typeof batch) => [...new Set(found.filter((f) => store(f) === s).map((f) => f.id))].filter((id) => !s.known.has(id) && (s.miss.get(id) ?? 0) <= now);
        const need = ask(batch), verify = ask(checked);
        if (need.length || verify.length) {
          // neutral until the lookup answers: no dimmed "Account Deleted" / grey picture flashing before "Banned" (owner 2026-12-19)
          const wait = found.filter((f) => need.includes(f.id) || verify.includes(f.id)).map((f) => f.card);
          wait.forEach((c) => c.setAttribute(WAIT, ""));
          try {
            const [r, c] = await Promise.all([lookupIdentities(need), native ? native.check(verify) : { found: new Map<number, Identity & { banned: boolean }>(), failed: false }]);
            if (!alive) return;
            for (const [id, ident] of r.found) batch.known.set(id, { ident, banned: true, url: null, asking: false, nextTry: 0 });
            for (const [id, { banned, ...ident }] of c.found) checked.known.set(id, { ident, banned, url: null, asking: false, nextTry: 0 });
            for (const [ids, res, s] of [[need, r, batch], [verify, c, checked]] as const) for (const id of ids) if (!res.found.has(id)) s.miss.set(id, Date.now() + (res.failed ? FAIL_MS : MISS_MS));
          } finally { wait.forEach((c) => c.removeAttribute(WAIT)); } // synchronous with the paint below: no frame in between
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
