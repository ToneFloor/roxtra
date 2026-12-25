// One picture of a page as the studio shows it, and what nobody answered: node scripts/clips/look.mjs /home out.png [settings as JSON]
import { openStudio } from "./studio.mjs";
const [page, out, settings = "{}"] = process.argv.slice(2), s = await openStudio({ scale: 1 });
try {
  const p = await s.open({ page, settings: JSON.parse(settings) }), t = [];
  p.on("console", (m) => { if (m.type() === "error") t.push(m.text().slice(0, 200)); });
  p.on("pageerror", (e) => t.push(`! ${String(e).slice(0, 200)}`));
  await p.waitForTimeout(Number(process.env.WAIT ?? 5000));
  await p.screenshot({ path: out });
  console.log("missing:\n" + [...s.missing.keys()].map((x) => `  ${x.slice(0, 260)}`).join("\n"));
  if (process.env.ERRORS) console.log(t.slice(0, 20).join("\n"));
} finally { await s.close(); }
