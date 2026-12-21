// What the user sees after a press on any ROXTRA join button: where it goes, never that the game opened (browsers don't tell).
import { h, setting } from "../../../core";
import { mask, progress, toast } from "../../../ui";

/** auto: Roblox picks the server. server: one the user or a quick join picked. friend: Queue to join. */
export type LaunchNotice = { kind: "auto" | "server" | "friend"; title?: string; thumb?: string; names?: readonly string[]; region?: string };

const HINT_MS = 3000, clean = (t: string | undefined) => (t ?? "").replace(/\s+/g, " ").trim();

/** Streamer mode hides friends' names. */
export function namesHidden(s: Readonly<Record<string, unknown>>): boolean {
  const p = s["streamer.preset"];
  return p === "streaming" || p === "recording" || (p === "custom" && s["streamer.p.friends"] === true);
}
export const hideNames = (): boolean => namesHidden({ "streamer.preset": setting("streamer.preset"), "streamer.p.friends": setting("streamer.p.friends") });

/** "auto" never claims a place or a person: Roblox has not told us. */
export function launchLine(l: LaunchNotice, hidden: boolean): string {
  if (l.kind === "auto") return "Automatic server";
  const all = (l.names ?? []).map(clean).filter(Boolean), names = hidden ? [] : all;
  const who = l.kind === "friend" ? `Joining ${names[0] ?? "your friend"}`
    : names.length ? `Server with ${names.slice(0, 2).join(", ")}${names.length > 2 ? ` +${names.length - 2}` : ""}`
    : all.length ? `Server with ${all.length > 1 ? "friends" : "a friend"}` : "Selected server";
  const region = clean(l.region);
  return region ? `${who} · ${region}` : who;
}

/** A picture the page already shows, from Roblox's picture server: the notice makes no request. "" otherwise. */
export function shownThumb(img: HTMLImageElement | null | undefined): string {
  const src = img?.complete && img.naturalWidth ? img.currentSrc || img.src : "";
  return /^https:\/\/[a-z0-9.-]+\.rbxcdn\.com\//i.test(src) ? src : "";
}

let open: { close(): void } | null = null;
const only = (t: { close(): void }) => { open?.close(); open = t; };

export function showLaunch(l: LaunchNotice): void {
  const title = clean(l.title), line = h("div", { class: "muted small" }, launchLine(l, hideNames()));
  const hint = h("div", { class: "muted small", hidden: true }, "Nothing yet? Look for your browser's \"Open Roblox\" prompt.");
  const picture = l.thumb ? h("img", { src: l.thumb, alt: "", style: { width: "40px", height: "40px", borderRadius: "var(--rx-r2)", objectFit: "cover", flex: "none" } }) : null;
  const body = h("div", { id: "rx-launch", style: { width: "min(320px, 70vw)" } },
    h("div", { style: { display: "flex", gap: "12px", alignItems: "center", margin: "6px 0 10px" } }, picture, h("div", { style: { minWidth: "0" } }, title ? h("b", null, title) : null, l.names?.length ? mask(line, "friends") : line)),
    progress({ label: "Opening Roblox", value: null }).el, hint);
  only(toast({ text: "Opening Roblox…", body, ms: 8000 }));
  setTimeout(() => { hint.hidden = false; }, HINT_MS);
}

/** The lookup took longer than a click lasts: one more press joins at once. */
export function showLate(join: () => void): void {
  only(toast({ text: "Your server is ready", ms: 20_000, action: { label: "Join now", onPress: join } }));
}
