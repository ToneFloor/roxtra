// guests.json: who the owner shares this account with, and their limits. Written by guests.mjs only.
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { SWITCHES } from "../tools/guest.mjs";
import { HOME, isObj } from "./state.mjs";

/** @typedef {{name: string, account: number, robuxPerDay: number, allow: string[]}} Guest */
export const GUESTS_FILE = join(HOME, "guests.json");
export const NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const whole = (/** @type {unknown} */ v, /** @type {number} */ min) => typeof v === "number" && Number.isSafeInteger(v) && v >= min;
/** @param {any} g @returns {g is Guest} */
const isGuest = (g) => isObj(g) && typeof g.name === "string" && NAME.test(g.name) && whole(g.account, 1) && whole(g.robuxPerDay, 0) && Array.isArray(g.allow) && g.allow.every((k) => typeof k === "string" && Object.hasOwn(SWITCHES, k));
/** Throws when the file is damaged, or when somebody else on this computer could have written it. @returns {Guest[]} */
export function readGuests(file = GUESTS_FILE) {
  let text; try { text = readFileSync(file, "utf8"); } catch (e) { if (/** @type {any} */ (e).code === "ENOENT") return []; throw e; }
  if (process.platform !== "win32" && (statSync(file).mode & 0o022) !== 0) throw new Error(`${file} can be changed by other users of this computer. Run: chmod 600 ${file}`);
  let list; try { list = JSON.parse(text).guests; } catch { list = null; }
  if (!Array.isArray(list) || !list.every(isGuest) || new Set(list.map((g) => g.name)).size !== list.length) throw new Error(`${file} is damaged.`);
  return list;
}
/** Who has access. A damaged file lets nobody in. @returns {string[]} */
export const guestNames = () => { try { return readGuests().map((g) => g.name); } catch { return []; } };
