// The launcher with its guards and its notice. Loaded once, on the first press: every ROXTRA button shares the notice and the double-press check.
import { createJoin } from "./guard";
import { launch } from "./launcher";
import { showLate, showLaunch } from "./notice";

export { say } from "./notice";

export const join = createJoin({ launch, showLaunch, showLate });
