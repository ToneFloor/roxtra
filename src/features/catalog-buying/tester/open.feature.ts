// The way into the UGC Tester: from other areas through public.ts, and from roblox.com/my/avatar#rx-ugc or #rx-ugc=<ids>.
import type { Ctx, Feature, Start } from "../../../core";
import { doors } from "../doors.shared";
import { parseRefs, type Ref } from "./refs";

export const feature: Feature = { on: "avatar.ugcTester", pages: ["item", "bundle", "avatar"], when: "idle" };
export const start: Start = (ctx) => {
  const open = doors.tester = async (c: Ctx, refs: readonly Ref[], from?: Element) => (await import("./panel")).openTester(c, refs, from);
  ctx.undo(() => { if (doors.tester === open) doors.tester = null; });
  // the kit is fetched for the message only: this file is in the start of every avatar page
  const link = () => { const m = ctx.page.name === "avatar" && /^#rx-ugc(?:=(.*))?$/.exec(location.hash); if (m) open(ctx, parseRefs(decode(m[1] ?? ""))).catch((e: unknown) => import("../../../ui").then((ui) => ui.oops(e))); };
  link(); ctx.url(link);
};
const decode = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };
