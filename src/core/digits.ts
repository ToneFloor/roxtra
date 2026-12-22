// Streamer mode: short text that a blur can give away. These parts are invisible instead. Its own file, so core.js doesn't carry it into every page.
import type { Part } from "./privacy";

export const DIGITS: readonly Part[] = ["robux", "personal", "amounts"];
