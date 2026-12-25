// Films clips: node scripts/clips/record.mjs home [home.usernames ...] [--to folder]. Without names, all of a file. Prints size and length of each.
// SHEET=folder also writes six pictures of each clip into one jpg, to look at.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { openStudio } from "./studio.mjs";
const args = process.argv.slice(2), to = args.includes("--to") ? args.splice(args.indexOf("--to"), 2)[1] : "src/features/settings-ui/clips", [file, ...only] = args;
const scenes = (await import(`./scenes/${file}.mjs`)).default, names = only.length ? only : Object.keys(scenes);
for (const n of names) if (!scenes[n]) throw new Error(`No scene ${n} in scenes/${file}.mjs`);
const studio = await openStudio(scenes[names[0]].screen);
let bad = 0;
try {
  for (const n of names) {
    try { const r = await studio.film(n, scenes[n], path.join(to, `${n}.webm`)); console.log(`${n}: ${r.seconds} s, ${r.frames} frames, ${r.kb} KB`);
      if (process.env.SHEET) { fs.mkdirSync(process.env.SHEET, { recursive: true }); execFileSync("ffmpeg", ["-v", "error", "-y", "-i", r.file, "-vf", `fps=${6 / r.seconds},scale=480:-2,tile=3x2`, "-frames:v", "1", path.join(process.env.SHEET, `${n}.jpg`)]); }
    }
    catch (e) { bad++; console.log(`${n}: FAILED ${String(e.stderr || e).slice(0, 600)}`); }
  }
  if (process.env.MISSING) fs.writeFileSync(process.env.MISSING, [...studio.missing.keys()].join("\n"));
} finally { await studio.close(); }
process.exitCode = bad ? 1 : 0;
