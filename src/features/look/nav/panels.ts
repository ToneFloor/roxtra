// What opens under two of the top bar's buttons. Both CHANGE THE ACCOUNT, each change only after the confirm window.
import { h, type Ctx } from "../../../core";
import { read, write } from "../../../core/net";
import { readFor, updateFor } from "../../../core/store";
import { button } from "../../../ui";
import { emptyState, failed, skeleton, swap } from "../../../ui/flow.shared";
import { openPopover } from "../../../ui/float.shared";
import { toast } from "../../../ui/toast.shared";
import { confirm } from "../../../ui/window.shared";
import { betaRows, keepSeen, parseJoined, parsePrograms, SEEN, type Row } from "./beta";

const panel = (label: string, at: HTMLElement, body: HTMLElement) => openPopover(at, { label, body: h("div", { class: "panel" }, h("h3", null, label), body) });

/** The two buttons Home has, on any page. */
export async function privacy(ctx: Ctx, me: number, at: HTMLElement): Promise<void> {
  const { privacyButtons } = await import("../../home-friends/public"), open = new AbortController();
  void panel("Quick privacy", at, h("div", { class: "stack" }, await privacyButtons(ctx, me, open.signal))).closed.then(() => open.abort());
}

const API = "https://apis.roblox.com/test-pilot-api/v1";
export async function beta(ctx: Ctx, me: number, at: HTMLElement): Promise<void> {
  const box = h("div", null, skeleton("text", { count: 3 })), pop = panel("Beta programs", at, box);
  // fresh: the user may have joined on another device
  const joinedNow = () => read(ctx, `${API}/opt-in`, { private: true, fresh: true, retry: false, parse: parseJoined });
  const load = async () => {
    try {
      const [offered, joined, kept] = await Promise.all([
        read(ctx, `${API}/beta-programs`, { private: true, retry: false, parse: parsePrograms }), joinedNow(),
        readFor(me, [SEEN]).then((g) => g[SEEN]).catch(() => null)]);
      if (offered.length) void updateFor(me, [SEEN], (have) => ({ [SEEN]: keepSeen(offered, have[SEEN]) })).catch(() => {});
      const rows = betaRows(offered, joined, kept);
      void swap(box, rows.length ? [h("div", { class: "muted small" }, "You can be in one program at a time."), rows.map((r) => line(r, rows.find((x) => x.state === "joined")))]
        : emptyState({ title: "No beta programs", text: "Roblox offers you none right now." }), { from: "fade" });
    } catch (e) {
      if (!ctx.signal.aborted) void swap(box, failed("Couldn't load the beta programs.", e, () => { void swap(box, skeleton("text", { count: 3 })); void load(); }), { from: "fade" });
    }
  };
  const line = (r: Row, current: Row | undefined) => {
    const leave = r.state === "joined", b = r.state === "gone" ? null : button({ label: leave ? "Leave" : "Join", size: "s", onPress: () => void set() });
    const set = async () => {
      const yes = await confirm({ signal: ctx.signal, title: `${leave ? "Leave" : "Join"} ${r.name}?`, confirm: leave ? "Leave program" : "Join program",
        body: leave ? "This changes your Roblox account. You stop getting this program's test versions." : `This changes your Roblox account. Your Roblox app gets this program's test versions, which can be less stable.${current ? ` You leave ${current.name}.` : ""}` });
      if (!yes || ctx.signal.aborted) return;
      b?.set({ busy: true });
      const now = await joinedNow().catch(() => null);
      if (now !== (current?.id ?? "")) {
        toast({ kind: "bad", ms: 0, text: now === null ? "Your programs can't be read right now. Nothing was changed." : "Your programs changed meanwhile. Nothing was changed." });
        b?.set({ busy: false });
        if (pop.el.isConnected) void load();
        return;
      }
      const o = await write(ctx, `${API}/opt-in`, { as: me, body: { programId: leave ? "" : r.id } });
      toast(o.state === "done" ? { text: leave ? `You left ${r.name}` : `You joined ${r.name}`, kind: "good" } : { kind: "bad", ms: 0, text:
        o.state === "unknown" ? "This may have worked, Roblox did not answer. Open Beta programs again to see." : o.why === "account" ? "Another account is logged in now. Nothing was changed. Reload the page."
          : o.why === "challenge" ? "Roblox wants a security check first. Nothing was changed." : "Roblox did not accept this. Nothing was changed." });
      b?.set({ busy: false });
      if (pop.el.isConnected) void load();
    };
    return h("div", { class: "row", "data-program": r.id }, h("div", null, h("b", null, r.name), h("div", { class: "small muted" }, r.state === "gone" ? "No longer offered" : r.desc)), b?.el);
  };
  await load();
}
