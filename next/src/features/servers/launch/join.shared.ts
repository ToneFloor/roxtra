// The launcher with its guards and its notice. One per page: every ROXTRA button shares the notice and the double-press check.
import { createJoin } from "./guard";
import { launch } from "./launcher";
import { showLate, showLaunch } from "./notice";

export type { JoinOptions, JoinResult } from "./guard";
export const join = createJoin({ launch, showLaunch, showLate });
