// "Add to playlist": tick the lists an experience is in. Ticks save at once.
import { h } from "../../../core";
import { button, mask } from "../../../ui";
import { openPopover } from "../../../ui/float.shared";
import { swap } from "../../../ui/flow.shared";
import { checkbox, textField } from "../../../ui/forms.shared";
import { iPlus } from "../../../ui/icons";
import type { Game } from "../public";
import { MAX_NAME, type PlaylistState } from "./playlists";
import { changeLists, playlists } from "./playlistStore";

export async function openAdd(signal: AbortSignal, anchor: HTMLElement, game: Game, all: () => void): Promise<void> {
  const state = await playlists();
  if (signal.aborted) return;
  const item = { universeId: game.universeId, rootPlaceId: game.placeId, name: game.name }, rows = h("div"), foot = h("div"), error = h("p", { class: "small", role: "alert", style: { color: "var(--rx-neg)" } });
  const save = <T>(p: Promise<T>): Promise<T> => { error.textContent = ""; return p.catch((e: unknown) => { error.textContent = e instanceof Error ? e.message : "Couldn't save"; throw e; }); };
  const draw = (s: PlaylistState) => rows.replaceChildren(...s.lists.map((l) => {
    const n = h("span", { class: "muted small num" }, l.items.length);
    const box = checkbox({ label: l.name, checked: l.items.some((i) => i.universeId === game.universeId), onChange: (on) => save(changeLists(on ? { type: "add", id: l.id, item } : { type: "remove", id: l.id, universeId: game.universeId }))
      .then((next) => { n.textContent = String(next.lists.find((x) => x.id === l.id)?.items.length ?? 0); }) });
    box.el.style.flex = "1"; box.el.style.minWidth = "0";
    return h("div", { style: { display: "flex", alignItems: "center", gap: "12px", minHeight: "36px" } }, box.el, n);
  }));
  const more = () => button({ label: "New playlist", icon: iPlus, kind: "quiet", size: "s", onPress: () => {
    let making = false;
    const name = textField({ label: "New playlist", hideLabel: true, placeholder: "Name, then Enter", maxLength: MAX_NAME, onSubmit: (v) => {
      if (making) return; // Enter twice is one playlist
      making = true;
      const id = `p${crypto.randomUUID()}`;
      save(changeLists({ type: "create", name: v, id }).then(() => changeLists({ type: "add", id, item }))).then((s) => { draw(s); if (name.input.value === v) void swap(foot, more()); }, () => {}).finally(() => { making = false; });
    } });
    void swap(foot, name.el);
    name.input.focus();
  } }).el;
  draw(state); foot.append(more());
  const pop = openPopover(anchor, { label: "Add to playlist", body: mask(h("div", { style: { display: "grid", gap: "8px", width: "240px" } }, h("h3", null, "Add to playlist"), rows, foot, error,
    button({ label: "All playlists", size: "s", wide: true, onPress: () => { pop.close(); all(); } }).el), "roxtra") }), close = () => pop.close();
  signal.addEventListener("abort", close, { once: true });
  void pop.closed.then(() => signal.removeEventListener("abort", close));
}
