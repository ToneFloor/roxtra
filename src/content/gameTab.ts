import { h, waitFor } from "../shared/dom";
import { placeIdFromPath, positiveId } from "../shared/gameextras";

export const placeId = placeIdFromPath(location.pathname) ?? 0;
export type GameContext = { placeId: number; universeId: number; rootPlaceId: number; name: string };

export async function gameContext(): Promise<GameContext | null> {
  const meta = await waitFor<HTMLElement>("#game-detail-meta-data", 20000);
  const universeId = positiveId(meta?.dataset.universeId);
  if (!meta || !universeId) return null;
  const rootPlaceId = positiveId(meta.dataset.rootPlaceId) ?? placeId;
  return { placeId, universeId, rootPlaceId, name: meta.dataset.placeName ?? "" };
}

export async function gameTab(id: string, label: string, hash: string, load: (pane: HTMLElement) => Promise<void>) {
  const [tabs, content] = await Promise.all([
    waitFor<HTMLElement>("#horizontal-tabs", 20000),
    waitFor<HTMLElement>(".tab-content.rbx-tab-content", 20000),
  ]);
  const target = "tab-" + id;
  if (!tabs || !content || document.getElementById(target)) return;
  const li = h("li", { id: target, class: "rbx-tab " + target },
    h("a", { class: "rbx-tab-heading", href: hash }, h("span", { class: "text-lead" }, label)));
  const pane = h("div", { id, class: "tab-pane " + id });
  tabs.style.display = "flex";
  tabs.style.flexWrap = "nowrap";
  tabs.append(li);
  for (const t of tabs.querySelectorAll<HTMLElement>(":scope > li")) Object.assign(t.style, { width: "auto", flex: "1 1 auto", float: "none", minWidth: "0" });
  content.append(pane);

  function activate() {
    for (const e of document.querySelectorAll("#horizontal-tabs > li.active, .tab-content.rbx-tab-content > .tab-pane.active")) e.classList.remove("active");
    li.classList.add("active");
    pane.classList.add("active");
    void load(pane);
  }
  li.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    activate();
    if (location.hash !== hash) location.hash = hash;
  });
  tabs.addEventListener("click", (e) => {
    const t = (e.target as Element).closest("li");
    if (t && t !== li) { li.classList.remove("active"); pane.classList.remove("active"); }
  });
  const followHash = () => { if (location.hash === hash) activate(); };
  window.addEventListener("hashchange", followHash);
  if (location.hash === hash) setTimeout(followHash, 300);
}
