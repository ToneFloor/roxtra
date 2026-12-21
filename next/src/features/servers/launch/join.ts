// The launcher with its guards and its notice. Loaded once, on the first press: every ROXTRA button shares the notice and the double-press check.
import { toast } from "../../../ui/toast.shared";
import { createJoin } from "./guard";
import { launch } from "./launcher";
import { showLate, showLaunch } from "./notice";

export const join = createJoin({ launch, showLaunch, showLate });
let last: { close(): void } | null = null;
/** One short message at a time. */
export function say(text: string): void { last?.close(); last = toast({ text }); }
