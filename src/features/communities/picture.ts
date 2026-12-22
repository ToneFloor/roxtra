// A round or square picture that shows the initial until Roblox's picture is there.
import { h } from "../../core";
import { thumb, type ThumbKind } from "../../core/lookups";
import type { Life } from "../../core/net";
import { avatar } from "../../ui/flow.shared";

export function picture(life: Life, kind: ThumbKind, id: number, name: string, size = 40): HTMLElement {
  const box = h("span", { class: "pic" }, avatar({ name, size }));
  void thumb(life, kind, id, size > 48 ? "150x150" : kind === "users/avatar-headshot" ? "48x48" : "150x150").then((src) => { if (src) box.replaceChildren(avatar({ name, src, size })); }, () => {}); // the initial stays
  return box;
}
/** Name, link and picture of a member, for a table cell. */
export const person = (life: Life, m: { readonly userId: number; readonly displayName: string; readonly username: string }): HTMLElement =>
  h("div", { class: "who" }, picture(life, "users/avatar-headshot", m.userId, m.displayName, 32), h("div", null, h("a", { href: `/users/${m.userId}/profile`, target: "_blank", rel: "noopener" }, m.displayName), h("div", { class: "small muted" }, `@${m.username}`)));
