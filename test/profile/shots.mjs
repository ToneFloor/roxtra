// Pictures for looking at: SHOTS=folder. GitHub always takes them. Else nothing is taken.
import fs from "node:fs";
import path from "node:path";
const DIR = process.env.SHOTS || (process.env.CI && "shots/profile");
export async function shot(page, name) { if (!DIR) return; fs.mkdirSync(DIR, { recursive: true }); await page.screenshot({ path: path.join(DIR, `${name}.png`) }); }
