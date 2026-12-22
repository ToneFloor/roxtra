// "+10.0%", green when that is good news.
import { h } from "../../../core";
import type { Child } from "../../../ui";
import { percent } from "../money/format";
import type { Diff } from "./series";

/** `good`: which direction is good news. */
export const change = (d: Diff | null, good: 1 | -1): Child => (d ? h("span", { class: Math.abs(d.pct) < 0.05 ? "" : d.pct * good > 0 ? "pos" : "neg" }, percent(d.pct)) : "Unknown");
