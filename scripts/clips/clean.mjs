// Turns captured pages (one .har per page, saved while signed in) into pages the studio can use: node scripts/clips/clean.mjs <folder with .har files>
// Kept: the html with every trace of the account replaced by Milo, Roblox's switches (which design a page gets), and its public files. Nothing else:
// answers about people, money, chats or games played are never kept, answers.mjs makes them up. Both folders stay outside the repo.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { HOME, ME } from "./people.mjs";

const from = process.argv[2], sha = (s) => createHash("sha1").update(s).digest("hex"), at = (...p) => path.join(HOME, ...p);
for (const d of ["pages", "net"]) fs.mkdirSync(at(d), { recursive: true });
const switches = fs.existsSync(at("switches.json")) ? JSON.parse(fs.readFileSync(at("switches.json"), "utf8")) : { layers: {}, bundles: {}, plain: {} };
const text = (c) => c.encoding === "base64" ? Buffer.from(c.text ?? "", "base64") : Buffer.from(c.text ?? "", "utf8");
const PLAIN = /^https:\/\/(locale\.roblox\.com\/v1\/locales|apis\.roblox\.com\/platform-chat-api\/v1\/metadata|friends\.roblox\.com\/v1\/metadata|apis\.roblox\.com\/(access-management|app-configuration)\/)/;

const pages = [];
for (const f of fs.readdirSync(from).filter((x) => x.endsWith(".har"))) {
  const name = f.slice(0, -4), { log } = JSON.parse(fs.readFileSync(path.join(from, f), "utf8")), docs = log.entries.filter((e) => /^https:\/\/www\.roblox\.com\//.test(e.request.url) && /text\/html/.test(e.response.content.mimeType ?? "") && (e.response.content.text ?? "").length > 20_000);
  let files = 0;
  for (const { request: q, response: r } of log.entries) {
    const u = new URL(q.url);
    if (r.status !== 200) continue;
    if (/product-experimentation-platform/.test(u.pathname) && q.method !== "OPTIONS") {
      const d = JSON.parse(text(r.content));
      for (const [k, v] of Object.entries(d.layers ?? (u.pathname.match(/layers\/([^/]+)\//) ? { [u.pathname.match(/layers\/([^/]+)\//)[1]]: d } : {}))) switches.layers[k] = { ...v, ...(v && "primaryUnitValue" in v ? { primaryUnitValue: ME.id } : {}) };
    } else if (/\/guac-v2\/v1\/bundles\//.test(u.pathname) && q.method === "GET") switches.bundles[u.pathname.split("/").pop()] = JSON.parse(text(r.content));
    else if (PLAIN.test(q.url) && q.method === "GET") switches.plain[u.origin + u.pathname] = JSON.parse(text(r.content));
    else if (/\/user-settings\/settings-and-options/.test(u.pathname) && q.method === "GET") // which choices Roblox's settings offer; what the account chose is not kept
      switches.plain[u.origin + u.pathname] = Object.fromEntries(Object.entries(JSON.parse(text(r.content))).map(([k, v]) => [k, { ...v, currentValue: v.options?.[0]?.option?.optionValue ?? null }]));
    else if (q.method === "GET" && /(^|\.)rbxcdn\.com$|^cdn\.foundation|foundation/.test(u.hostname) && r.content.text) {
      const file = at("net", sha(q.url));
      if (!fs.existsSync(file)) { fs.writeFileSync(`${file}.txt`, `200\n${r.content.mimeType}`); fs.writeFileSync(file, text(r.content)); files++; }
    }
  }
  if (!docs[0]) { console.log(name, "has no page"); continue; }
  pages.push([name, text(docs[0].response.content).toString("utf8"), files]);
}
// who was signed in: most pages say it in a tag, the avatar page only inside its data
const tag = pages.map(([, html]) => /<meta name="user-data"[^>]*>/.exec(html)?.[0]).find(Boolean) ?? "", was = (k) => (new RegExp(`data-${k}=("[^"]*"|'[^']*'|[^>\\s]*)`, "i").exec(tag)?.[1] ?? "").replace(/^["']|["']$/g, "");
const id = was("userid"), user = was("name"), shown = was("displayName"), plain = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
if (!/^\d+$/.test(id) || !user || !shown) throw new Error("No page of a signed-in account");
const word = (t) => new RegExp(`(?<![\\w])${plain(t)}(?![\\w])`, "gi");
/** The display name is an everyday word: only where it stands alone between quotes or tags, or before Roblox's own page title. */
/** The newer pages send the balance as a row of their own: `robuxStream` names it. */
const poor = (t) => { const row = /robuxStream\\*":\\*"\$@([0-9a-f]+)/.exec(t)?.[1]; return row ? t.replace(new RegExp(`(["n]${row}:)\\d+`, "g"), (_, a) => `${a}12480`) : t; };
const mask = (t) => t.replaceAll(id, String(ME.id)).replace(word(user), ME.name).replace(new RegExp(`(["'>]\\s*)${plain(shown)}(?=\\s*(?:\\\\?["']|<|- Roblox))`, "gi"), `$1${ME.display}`);
for (const [name, was, files] of pages) {
  const html = mask(poor(was).replace(/(<meta name="csrf-token"[^>]*data-token=)("[^"]*"|'[^']*')/gi, '$1"clips"')
    .replace(/(data-(?:bound-auth-token|secure-authentication)[\w-]*list=)("[^"]*"|'[^']*')/gi, '$1"{}"').replace(/(data-created=)("[^"]*"|'[^']*')/gi, '$1"6/2/2017 3:00:00 PM"').replace(/(data-user-balance-robux=)("[^"]*"|'[^']*')/gi, '$1"12480"')
    .replace(/<script[^>]*(?:px-cloud|perimeterx|googletagmanager|google-analytics|evidon|sentry)[^>]*>[\s\S]*?<\/script>/gi, ""));
  fs.writeFileSync(at("pages", `${name}.html`), html);
  console.log(name, `${Math.round(html.length / 1024)} KB, ${files} new files`);
}
fs.writeFileSync(at("switches.json"), mask(JSON.stringify(switches)));
console.log(Object.keys(switches.layers).length, "layers", Object.keys(switches.bundles).length, "bundles", Object.keys(switches.plain).length, "plain");
