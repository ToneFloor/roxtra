// Pictures for looking at: SHOTS=folder. Without it nothing is taken.
import fs from "node:fs";
import path from "node:path";
export async function shot(page, name) { if (!process.env.SHOTS) return; fs.mkdirSync(process.env.SHOTS, { recursive: true }); await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }); }
