// "Likely AI generated with Build" under a game's maturity label (games.aiThumbNotice). Lazy module content/aithumb-ui.js
// (pages/game.ts). Read only once that label is on screen: one media list, then economy details of at most 5 thumbnail images,
// stopping at the first match. A guess from the image's name and dates, worded as one.
// Adapted from RoValra (GPL-3.0) src/content/features/games/about/thumbnailAiDisclosure.js@4c2206d, https://github.com/NotValra/RoValra. Modified for Roxtra.
import { loadSettings } from "../shared/settingsCore";
import { h, injectStyle, waitFor } from "../shared/dom";
import { rbx } from "../shared/api";
import { looksBuildMade, mediaImageIds } from "../shared/rovalraMkt";

const CSS = `.rx-aithumb{margin-top:4px;font:12px/16px var(--rx-font);color:var(--rx-text-muted)}`;

async function flagged(universe: number): Promise<boolean> {
  const media = await rbx<unknown>(`https://games.roblox.com/v2/games/${universe}/media?fetchAllExperienceRelatedMedia=false`, { ttl: 600_000, retry429: false }).catch(() => null);
  for (const id of mediaImageIds(media)) {
    const a = await rbx<unknown>(`https://economy.roblox.com/v2/assets/${id}/details`, { ttl: 600_000, retry429: false }).catch(() => null);
    if (looksBuildMade(a)) return true;
  }
  return false;
}

async function main() {
  const s = await loadSettings();
  if (!s["games.aiThumbNotice"]) return;
  const label = await waitFor<HTMLElement>("#game-age-recommendation-container", 20_000);
  const universe = Number(document.getElementById("game-detail-meta-data")?.dataset.universeId);
  if (!label || !Number.isSafeInteger(universe) || universe <= 0) return;
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    void flagged(universe).then((yes) => {
      if (!yes || document.querySelector(".rx-aithumb")) return;
      injectStyle("roxtra-aithumb", CSS);
      label.after(h("div", { class: "rx-aithumb", title: "An educated guess from the thumbnail's upload details, not a confirmation." }, "Thumbnail likely AI generated with Build"));
    });
  });
  io.observe(label);
}

void main();
