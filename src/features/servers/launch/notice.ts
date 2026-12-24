// What the user sees after a press on any ROXTRA join button: where it goes, never that the game opened (browsers don't tell).
import { h, setting } from "../../../core";
import { mask } from "../../../ui";
import { progress } from "../../../ui/flow.shared";
import { toast } from "../../../ui/toast.shared";
import type { JoinTarget } from "./uri";
import { hideNames, launchLine, type LaunchNotice } from "./words";

const HINT_MS = 3000, SHOW_MS = 8000;
let open: { close(): void } | null = null;
/** Escape closes it, unless something on top of the page took that press. */
const onKey = (e: KeyboardEvent) => { if (!e.isTrusted || e.key !== "Escape" || e.defaultPrevented) return; document.removeEventListener("keydown", onKey); open?.close(); open = null; };
const only = (t: { close(): void }) => { open?.close(); open = t; document.addEventListener("keydown", onKey); };
/** One short message. Like the notice of the next press, it takes the place of what stands there. */
export const say = (text: string): void => only(toast({ text }));

export function showLaunch(l: LaunchNotice, t: JoinTarget): void {
  const title = (l.title ?? "").trim(), line = h("div", { class: "muted small" }, launchLine(l, hideNames()));
  const hint = h("div", { class: "muted small", hidden: true, style: { marginTop: "8px" } }, "Nothing yet? Look for your browser's \"Open Roblox\" prompt.");
  const picture = l.thumb ? h("img", { src: l.thumb, alt: "", style: { width: "40px", height: "40px", borderRadius: "var(--rx-rp)", objectFit: "cover", flex: "none" } }) : null;
  const body = h("div", { id: "rx-launch", style: { width: "min(320px, 70vw)" } },
    h("div", { style: { display: "flex", gap: "12px", alignItems: "center", margin: "6px 0 10px" } }, picture, h("div", { style: { minWidth: "0" } }, title ? h("b", null, title) : null, l.names?.length ? mask(line, "friends") : line)),
    progress({ label: "Opening Roblox", value: null }).el, hint);
  const more = setting("games.joinInfo"), shown = toast({ text: "Opening Roblox…", body, ms: more ? 0 : SHOW_MS });
  only(shown);
  if (more) void import("./info").then((m) => m.details(body, line, !l.names?.length && !l.region, t, l.region ?? "")).catch(() => new Promise((go) => setTimeout(go, SHOW_MS))).then(() => shown.close());
  setTimeout(() => { hint.hidden = false; }, HINT_MS);
}

/** The lookup took longer than a click lasts: one more press joins at once. */
export function showLate(join: () => void): void {
  only(toast({ text: "Your server is ready", ms: 20_000, action: { label: "Join now", onPress: join } }));
}
