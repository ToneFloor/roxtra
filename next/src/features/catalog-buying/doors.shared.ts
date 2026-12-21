// How public.ts reaches this area's two windows. It can't name them itself: the worker reads public.ts too, and the build would put both in it.
import type { Ctx } from "../../core";
import type { Ref } from "./tester/refs";

/** Filled by search/button.feature.ts and tester/open.feature.ts while their setting is on. */
export const doors: { search: ((ctx: Ctx, text: string) => Promise<void>) | null; tester: ((ctx: Ctx, refs: readonly Ref[], from?: Element) => Promise<void>) | null } = { search: null, tester: null };
