// The launcher with its guards and its notice. One per page: every ROXTRA button shares the notice and the double-press check.
import type { Feature, Start } from "../../../core";
import { toast } from "../../../ui/toast.shared";
import { provide } from "../late.shared";
import { createJoin } from "./guard";
import { launch } from "./launcher";
import { showLate, showLaunch } from "./notice";

export const feature: Feature = { on: "always", pages: "*", when: { near: '[data-rx-late="servers-join"]' } };
export const start: Start = (ctx) => {
  let last: { close(): void } | null = null;
  provide(ctx, "join", { join: createJoin({ launch, showLaunch, showLate }), say(text) { last?.close(); last = toast({ text }); } });
};
