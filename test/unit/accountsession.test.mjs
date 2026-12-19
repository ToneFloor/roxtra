// Low (security report 2026-12-19): the switcher's new login cookie keeps the shape of the one it replaces. Synthetic values only.
// Fails before the fix: setLive always wrote a domain cookie (".roblox.com" or the original's domain even when it was host-only),
// defaulted sameSite to no_restriction and forced a one-year expiry.
import assert from "node:assert/strict";
import * as esbuild from "esbuild";

const out = await esbuild.build({ entryPoints: ["src/background/accountSession.ts"], bundle: true, format: "esm", write: false });
const writes = [];
globalThis.chrome = { cookies: { set: async (d) => { writes.push(d); return { ...d }; }, get: async () => null, remove: async () => {} } };
const S = await import("data:text/javascript;base64," + Buffer.from(out.outputFiles[0].text).toString("base64"));

const now = Date.now() / 1000;
const VALUE = "synthetic-session-value";
const set = async (like) => { writes.length = 0; await S.setLive(VALUE, like); assert.equal(writes.length, 1); return writes[0]; };
const base = { name: ".ROBLOSECURITY", value: "old", path: "/", secure: true, httpOnly: true, storeId: "0" };

// host-only original: stays host-only (no domain at all), keeps its sameSite and its expiry
const exp = Math.round(now + 30 * 86400);
let c = await set({ ...base, domain: "www.roblox.com", hostOnly: true, session: false, sameSite: "lax", expirationDate: exp });
assert.equal("domain" in c, false, "host-only stays host-only");
assert.equal(c.sameSite, "lax"); assert.equal(c.expirationDate, exp, "the original expiry is kept");
assert.equal(c.url, "https://www.roblox.com/"); assert.equal(c.secure, true); assert.equal(c.httpOnly, true); assert.equal(c.value, VALUE);

// domain original: keeps its own domain and sameSite, never widened
c = await set({ ...base, domain: ".roblox.com", hostOnly: false, session: false, sameSite: "no_restriction", expirationDate: exp });
assert.equal(c.domain, ".roblox.com"); assert.equal(c.sameSite, "no_restriction", "no_restriction only when the original was");
c = await set({ ...base, domain: ".www.roblox.com", hostOnly: false, session: false, sameSite: "strict", expirationDate: exp });
assert.equal(c.domain, ".www.roblox.com", "not widened to .roblox.com"); assert.equal(c.sameSite, "strict");

// session original: stays a session cookie
c = await set({ ...base, domain: ".roblox.com", hostOnly: false, session: true, sameSite: "lax" });
assert.equal("expirationDate" in c, false, "a session cookie stays one");

// sameSite unknown: left to the browser, not no_restriction
c = await set({ ...base, domain: ".roblox.com", hostOnly: false, session: false, sameSite: "unspecified", expirationDate: exp });
assert.equal("sameSite" in c, false);

// an expiry already (nearly) past would delete the new cookie: one year instead
c = await set({ ...base, domain: ".roblox.com", hostOnly: false, session: false, sameSite: "lax", expirationDate: now - 5 });
assert.ok(c.expirationDate > now + 360 * 86400);

// no original (signed out): Roblox's own shape, lax, not no_restriction
c = await set(null);
assert.equal(c.domain, ".roblox.com"); assert.equal(c.sameSite, "lax"); assert.ok(c.expirationDate > now + 360 * 86400);
console.log("accountsession ok");
