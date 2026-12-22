// The addresses and the free CSS a theme pack may bring. A pack comes from a stranger, so this refuses with a reason and never repairs.
/** Characters, which is bytes for what these fields allow. */
export const LIMITS = { pack: 1_000_000, dataImage: 300_000, svg: 16_000, css: 64_000, name: 60, author: 60, description: 300, version: 20 } as const;

const PICTURE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
/** A picture inside the pack, or one on Roblox's own image servers. What comes back is safe inside url("..."). */
export function cleanImageUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (s.startsWith("data:")) return s.length <= LIMITS.dataImage && PICTURE.test(s) ? s : null;
  if (s.length > 2000 || !/^https:\/\/[a-z0-9.-]+\/[A-Za-z0-9\-._~/%?=&+]*$/i.test(s)) return null; // no quotes, brackets, spaces, backslashes, @ or port
  let u: URL;
  try { u = new URL(s); } catch { return null; }
  return u.hostname.endsWith(".rbxcdn.com") && !u.username && !u.password && !u.port && u.href.length <= 2000 && !/["'()\\\s]/.test(u.href) ? u.href : null;
}

/** What a browser does before it reads CSS (css-syntax-3, 3.3). Without it "\75<CR><LF>rl(" would look harmless here and be "url(" there. */
export const preprocessCss = (css: string): string => css.replace(/\r\n?|\f/g, "\n").replace(/\0/g, "\ufffd");
/** The text with its escapes undone (\75 rl( is url(), so the checks see what the browser sees. */
export function decodeCss(css: string, stripComments = false): string {
  const s = preprocessCss(css);
  return (stripComments ? s.replace(/\/\*[\s\S]*?(\*\/|$)/g, " ") : s).replace(/\\([0-9a-f]{1,6})[ \t\n]?|\\([\s\S])/gi, (_, hex?: string, ch?: string) => {
    if (!hex) return ch === "\n" ? "" : ch ?? "";
    const cp = parseInt(hex, 16);
    return cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff) ? String.fromCodePoint(cp) : "\ufffd";
  });
}
/** Every brace outside strings, comments and escapes has its partner, so the text can't end the block it is wrapped in. */
export function bracesBalanced(css: string): boolean {
  const s = preprocessCss(css);
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "\\") { if (s[i + 1] !== "\n") i++; }
    else if (c === "/" && s[i + 1] === "*") { const end = s.indexOf("*/", i + 2); if (end < 0) break; i = end + 1; }
    else if (c === "\"" || c === "'") { for (i++; i < s.length && s[i] !== c && s[i] !== "\n"; i++) if (s[i] === "\\") i++; } // a line end closes a forgotten string
    else if (c === "{") depth++;
    else if (c === "}" && --depth < 0) return false;
  }
  return depth === 0;
}

/** The pack's CSS never reaches these: Roblox's and our windows hold the confirm buttons. */
export const PACK_CSS_LIMIT = "[role=dialog],[role=alertdialog],dialog,[aria-modal=true],.modal,.modal-dialog,.modal-content,.modal-backdrop,#simplemodal-container,.simplemodal-wrap,[id^=rx-],[class*=rx-],.rxs,[class*=rxs-],[id^=roxtra],[class*=roxtra]";
export const scopePackCss = (css: string): string => `@scope (html) to (${PACK_CSS_LIMIT}) {\n${css}\n}`;

/** Against the text in lower case without any white space. */
const NEVER: readonly (readonly [test: RegExp, why: string])[] = [
  [/@import/, "@import is not allowed (it loads other files)"],
  [/@scope/, "@scope is not allowed (ROXTRA scopes the pack's css itself)"],
  [/expression\(/, "expression() is not allowed"],
  [/-moz-binding/, "-moz-binding is not allowed"],
  [/behavior:/, "behavior: is not allowed"],
  [/javascript:|vbscript:/, "javascript: and vbscript: are not allowed"],
  [/(^|[^\w-])(-webkit-)?(image-set|image|cross-fade|element|src)\(/, "image-set(), image(), cross-fade(), element() and src() are not allowed (use url())"],
  [/dialog|modal|confirm|popup|purchase|prompt|\[(role|aria-)/, "css may not touch dialogs, modals or confirm buttons (dialog, modal, confirm, popup, purchase, prompt, [role], [aria-*])"],
];
/** Why this CSS can't be used. Empty: it can. */
export function checkCss(css: string): string[] {
  if (css.length > LIMITS.css) return [`css is longer than ${LIMITS.css} characters`];
  // read twice, without comments and as written: a "/*" inside a string is no comment, so leaving comments out could hide a url()
  const text = `${decodeCss(css, true)}\n${decodeCss(css)}`, low = text.toLowerCase(), tight = low.replace(/\s+/g, "");
  const why = new Set(NEVER.filter(([test]) => test.test(tight)).map(([, w]) => w));
  if (/(^|[^\w-])(rxs?-|roxtra)/.test(low.replace(/rxt-/g, ""))) why.add("css may not touch ROXTRA's own panels (rx-, rxs-, roxtra): they hold the confirm buttons");
  if (!bracesBalanced(css)) why.add("css has unbalanced { } braces");
  // every url(), with its case kept (base64 needs it). "u r l (" is no url() in CSS, but refusing it costs nothing
  for (const m of text.matchAll(/u\s*r\s*l\s*\(\s*/gi)) {
    const at = m.index + m[0].length, quote = text[at], quoted = quote === "'" || quote === "\"", from = quoted ? at + 1 : at, end = text.indexOf(quoted ? quote : ")", from);
    const url = text.slice(from, end < 0 ? undefined : end).trim();
    if (!cleanImageUrl(url)) why.add(`url(${url.slice(0, 40)}${url.length > 40 ? "..." : ""}) is not allowed: only data:image/png|jpeg|webp|gif or https://*.rbxcdn.com`);
    if (why.size > 20) break; // enough reasons
  }
  return [...why];
}
